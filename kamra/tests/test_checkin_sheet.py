"""What the check-in sheet tells the desk beyond its steps: that the guest is
blacklisted, and how a rental's guest gets in."""

import frappe
from frappe.utils import add_to_date, get_datetime, now_datetime

from kamra.api import check_in, create_booking, set_guest_blacklist
from kamra.checkin import checkin_flow
from kamra.tests.audit_fixtures import (
	PROP_A,
	TODAY,
	AuditTestCase,
	d,
	make_property,
	make_reservation,
	make_room,
	make_room_type,
)


class CheckinSheetTest(AuditTestCase):
	properties = (PROP_A,)

	def setUp(self):
		super().setUp()
		make_property(PROP_A)
		self.res = make_reservation(PROP_A, make_room_type(PROP_A), TODAY, d(1))

	def test_blacklisted_guest(self):
		self.assertEqual(checkin_flow(self.res.name)["reservation"]["blacklisted"], 0)
		frappe.db.set_value("Guest", self.res.guest, {"blacklisted": 1, "blacklist_reason": "Left without paying"})
		shown = checkin_flow(self.res.name)["reservation"]
		self.assertEqual((shown["blacklisted"], shown["blacklist_reason"]), (1, "Left without paying"))

	def _blacklist(self, reason="Left without paying"):
		frappe.db.set_value("Guest", self.res.guest, {"blacklisted": 1, "blacklist_reason": reason})

	def _as(self, *roles):
		email = f"ut-blacklist-{frappe.scrub(roles[0])}@example.com"
		if not frappe.db.exists("User", email):
			frappe.get_doc({"doctype": "User", "email": email, "first_name": "UT", "enabled": 1,
				"user_type": "System User", "send_welcome_email": 0,
				"roles": [{"role": r} for r in roles]}).insert(ignore_permissions=True)
		frappe.set_user(email)  # nosemgrep: frappe-setuser -- the role under test
		self.addCleanup(frappe.set_user, "Administrator")

	def _room(self):
		room = make_room(PROP_A, self.res.room_type, "901")
		frappe.db.set_value("Reservation", self.res.name, "room", room)

	def _clean(self, room, minutes, **values):
		due = add_to_date(now_datetime(), minutes=minutes).replace(microsecond=0)
		frappe.get_doc({"doctype": "Housekeeping Task", "property": PROP_A, "room": room,
			"task_type": "Checkout Clean", "status": "Pending", "due_by": due, **values,
		}).insert(ignore_permissions=True)
		return str(due)

	def test_a_room_being_cleaned_says_when_it_is_ready(self):
		self.addCleanup(frappe.db.delete, "Housekeeping Task", {"property": PROP_A})
		clean, dirty, late = (make_room(PROP_A, self.res.room_type, n) for n in ("901", "902", "903"))
		frappe.db.set_value("Room", clean, "housekeeping_status", "Clean")
		for room in (dirty, late):
			frappe.db.set_value("Room", room, "housekeeping_status", "Dirty")
		self._clean(clean, 30)
		self._clean(dirty, 30)
		due = self._clean(dirty, 60, task_type="Inspection")
		self._clean(dirty, 90, task_type="Maintenance")
		self._clean(late, -30)
		free = {r["name"]: r["ready_by"] for r in checkin_flow(self.res.name)["rooms"]}
		self.assertEqual(free, {clean: None, dirty: due, late: None})
		frappe.db.set_value("Reservation", self.res.name, "room", dirty)
		self.assertEqual(checkin_flow(self.res.name)["room"]["ready_by"], due)

	def test_a_guest_not_blacklisted_needs_no_approval(self):
		self.assertIsNone(checkin_flow(self.res.name)["blacklist_block"])

	def test_front_desk_cannot_check_in_a_blacklisted_guest(self):
		self._room()
		self._blacklist()
		self._as("Front Desk")
		self.assertEqual(checkin_flow(self.res.name)["blacklist_block"],
		                 {"approved_by": None, "can_approve": False})
		with self.assertRaisesRegex(frappe.ValidationError, "blacklisted"):
			check_in(self.res.name)
		with self.assertRaises(frappe.PermissionError):
			check_in(self.res.name, blacklist_override_reason="I say so")

	def test_a_hotel_admin_checks_them_in_with_a_reason(self):
		self._room()
		# the fixtures' day is years ahead: not an early arrival here
		frappe.flags.kamra_checkin_steps_off = True
		self.addCleanup(frappe.flags.pop, "kamra_checkin_steps_off", None)
		self._blacklist()
		self.assertTrue(checkin_flow(self.res.name)["blacklist_block"]["can_approve"])
		with self.assertRaisesRegex(frappe.ValidationError, "blacklisted"):
			check_in(self.res.name, blacklist_override_reason="  ")
		check_in(self.res.name, blacklist_override_reason="Paid the old bill")
		self.assertEqual(frappe.db.get_value("Reservation", self.res.name, "status"), "Checked In")
		why = frappe.get_all("Agent Action Log", filters={"action_type": "blacklist_override",
			"reference_name": self.res.guest}, pluck="rationale")
		self.assertEqual(len(why), 1)
		self.assertIn("Checked in despite blacklist", why[0])
		self.assertIn("Paid the old bill", why[0])

	def test_the_approval_given_when_booking_counts_until_listed_again(self):
		self.addCleanup(frappe.flags.pop, "kamra_blacklist_override", None)
		self._blacklist()
		name = create_booking(PROP_A, self.res.room_type, d(3), d(4), self.res.guest_name,
			guest=self.res.guest, blacklist_override_reason="GM agreed")["reservation"]
		self.assertTrue(checkin_flow(name)["blacklist_block"]["approved_by"])
		set_guest_blacklist(self.res.guest, 1, "Did it again")
		self.assertIsNone(checkin_flow(name)["blacklist_block"]["approved_by"])

	def test_access_instructions_only_for_a_rental(self):
		frappe.db.set_value("Property", PROP_A, "access_instructions", "Gate code 1234")
		self.assertEqual(checkin_flow(self.res.name)["keys"]["access_instructions"], "")
		frappe.db.set_value("Property", PROP_A, "property_kind", "Short Term Rental")
		self.assertEqual(checkin_flow(self.res.name)["keys"]["access_instructions"], "Gate code 1234")

	def test_present_time_and_the_policy_check_out(self):
		"""Check-in records the present time; check-out stays on the agreed
		time, or the property's."""
		frappe.db.set_value("Property", PROP_A, "checkout_time", "10:00:00")
		flow = checkin_flow(self.res.name)
		self.assertLess(abs((now_datetime() - get_datetime(flow["now"])).total_seconds()), 60)
		self.assertEqual(flow["check_out_by"], "10:00")
		frappe.db.set_value("Reservation", self.res.name, "planned_check_out_time", "12:30:00")
		self.assertEqual(checkin_flow(self.res.name)["check_out_by"], "12:30")

	def test_says_whether_the_property_runs_outlets(self):
		frappe.db.set_value("Property", PROP_A, "enabled_modules", "front-desk,housekeeping")
		self.assertFalse(checkin_flow(self.res.name)["room_charges"]["outlets"])
		frappe.db.set_value("Property", PROP_A, "enabled_modules", "")
		self.assertTrue(checkin_flow(self.res.name)["room_charges"]["outlets"])

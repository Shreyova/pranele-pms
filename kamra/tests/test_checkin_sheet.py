"""What the check-in sheet tells the desk beyond its steps: that the guest is
blacklisted, and how a rental's guest gets in."""

import frappe
from frappe.utils import get_datetime, now_datetime

from kamra.checkin import checkin_flow
from kamra.tests.audit_fixtures import (
	PROP_A,
	TODAY,
	AuditTestCase,
	d,
	make_property,
	make_reservation,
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

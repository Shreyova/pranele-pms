"""The Details panel beside the desk lists: what the lists send for each row,
the guest's masked ID, the room when it is not ready, and what happened so
far."""

import frappe

from kamra.api import front_desk_snapshot, reservation_detail
from kamra.stay_details import activity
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


class StayDetailsTestCase(AuditTestCase):
	properties = (PROP_A,)

	def setUp(self):
		super().setUp()
		make_property(PROP_A)
		self.room_type = make_room_type(PROP_A)
		self.room = make_room(PROP_A, self.room_type, "901")
		self.res = make_reservation(PROP_A, self.room_type, TODAY, d(1), room=self.room)
		self.addCleanup(frappe.db.delete, "Housekeeping Task", {"property": PROP_A})

	def test_rows_carry_what_the_lists_show(self):
		frappe.db.set_value("Reservation", self.res.name, "planned_check_out_time", "11:00:00")
		frappe.db.set_value("Guest", self.res.guest, "guest_category", "VIP")
		row = next(r for r in front_desk_snapshot(PROP_A, TODAY)["arrivals"] if r.name == self.res.name)
		self.assertEqual(
			(row.vip, row.planned_check_out_time, row.room_type_name),
			(1, "11:00", frappe.db.get_value("Room Type", self.room_type, "room_type_name")))
		self.assertIn("booking_type", row)

	def test_the_id_shows_its_last_four_only(self):
		frappe.db.set_value("Guest", self.res.guest, {"id_type": "Passport", "id_number": "Z1234567"})
		guest = reservation_detail(self.res.name)["guest"]
		self.assertEqual((guest["id_type"], guest["id_number"]), ("Passport", "••••4567"))

	def test_room_state_only_when_it_is_not_ready(self):
		for status in ("Clean", "Inspected", "Ready"):
			frappe.db.set_value("Room", self.room, "housekeeping_status", status)
			self.assertIsNone(reservation_detail(self.res.name)["room_state"], status)
		frappe.db.set_value("Room", self.room, "housekeeping_status", "Dirty")
		self.assertEqual(reservation_detail(self.res.name)["room_state"],
		                 {"status": "Dirty", "cleaning": False, "assignee": None, "due_by": None})
		frappe.get_doc({
			"doctype": "Housekeeping Task", "property": PROP_A, "room": self.room,
			"task_type": "Checkout Clean", "status": "In Progress", "assigned_to_user": "Administrator",
			"due_by": f"{TODAY} 13:30:00",
		}).insert(ignore_permissions=True)
		state = reservation_detail(self.res.name)["room_state"]
		self.assertTrue(state["cleaning"])
		self.assertEqual((state["assignee"], state["due_by"]), (
			frappe.db.get_value("User", "Administrator", "full_name"), f"{TODAY} 13:30:00"))

	def test_activity_is_newest_first(self):
		res = frappe._dict(
			name="none", source="OTA", channel="Booking.com", creation="2026-01-01 09:00:00",
			precheckin_link_sent="2026-01-03 08:00:00", precheckin_on="2026-01-02 10:00:00")
		self.assertEqual([(e["kind"], e["at"]) for e in activity(res)], [
			("link_sent", "2026-01-03 08:00:00"),
			("precheckin", "2026-01-02 10:00:00"),
			("booked", "2026-01-01 09:00:00"),
		])
		self.assertEqual(activity(res)[-1]["source"], "Booking.com")

	def test_a_payment_is_dated_by_its_posting_and_not_after_leaving(self):
		frappe.db.set_value("Reservation", self.res.name, {
			"actual_check_in": f"{TODAY} 09:00:00", "actual_check_out": f"{TODAY} 11:00:00"})
		self.res.reload()
		folio = frappe.get_doc({
			"doctype": "Folio", "property": PROP_A, "reservation": self.res.name, "folio_type": "Guest",
			"payments": [{"posting_date": TODAY, "payment_kind": "Payment", "mode": "Cash", "amount": 500}],
		})
		folio.flags.ignore_validate = True
		folio.insert(ignore_permissions=True)
		events = [e for e in activity(self.res) if e["kind"] != "booked"]
		self.assertEqual([e["kind"] for e in events], ["checked_out", "payment", "checked_in"])
		self.assertEqual((events[1]["at"], events[1]["amount"], events[1]["mode"]), (TODAY, 500.0, "Cash"))

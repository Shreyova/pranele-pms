"""Shift handovers: each hotel has its own for a shift, and closing a till
adds to what staff wrote there instead of replacing it."""

from __future__ import annotations

import frappe

from kamra import cashier
from kamra.tests.audit_fixtures import PROP_A, PROP_B, TODAY, AuditTestCase, make_property


class ShiftHandoverPerHotelTestCase(AuditTestCase):
	properties = (PROP_A, PROP_B)

	def setUp(self):
		super().setUp()
		self.at(TODAY)
		for prop in self.properties:
			make_property(prop, business_date=TODAY)
			frappe.db.delete("Shift Handover", {"property": prop})
		frappe.db.delete("Shift Handover", {"shift_date": TODAY})

	def handover(self, prop, shift="Morning", **kw):
		return frappe.get_doc({"doctype": "Shift Handover", "property": prop, "shift": shift,
		                       "shift_date": TODAY, **kw}).insert(ignore_permissions=True)

	def close_a_till(self, prop):
		sess = cashier.open_session(prop, 500)["name"]
		cashier.close_session(sess, counted_cash=500)
		return sess

	def handovers(self, prop):
		return frappe.get_all("Shift Handover", {"property": prop, "shift_date": TODAY},
		                      ["name", "shift", "handover_notes"])

	def test_two_hotels_can_hand_over_the_same_shift(self):
		first = self.handover(PROP_A)
		second = self.handover(PROP_B)
		self.assertEqual(first.name, f"SHIFT-{TODAY}-Morning")
		self.assertEqual(second.name, f"SHIFT-{TODAY}-Morning-{PROP_B}")

	def test_one_hotel_still_has_one_per_shift(self):
		for prop in self.properties:
			self.handover(prop)
			with self.assertRaisesRegex(frappe.DuplicateEntryError, "already exists"):
				self.handover(prop)
		self.handover(PROP_A, "Evening")

	def test_a_till_closed_at_each_hotel_leaves_a_handover_at_each(self):
		for prop in self.properties:
			sess = self.close_a_till(prop)
			rows = self.handovers(prop)
			self.assertEqual(len(rows), 1)
			self.assertIn(sess, rows[0].handover_notes)

	def test_closing_a_till_keeps_what_staff_wrote(self):
		for shift in ("Morning", "Evening", "Night"):  # whichever the clock says it is
			self.handover(PROP_A, shift, handover_notes="Taxi at 5 AM for 204")
		sess = self.close_a_till(PROP_A)
		notes = [r.handover_notes for r in self.handovers(PROP_A) if sess in r.handover_notes]
		self.assertEqual(len(notes), 1)
		self.assertTrue(notes[0].startswith("Taxi at 5 AM for 204\nAuto from cashier session"))
		self.assertEqual(len(self.handovers(PROP_A)), 3)

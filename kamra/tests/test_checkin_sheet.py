"""What the check-in sheet tells the desk beyond its steps: that the guest is
blacklisted, and how a rental's guest gets in."""

import frappe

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

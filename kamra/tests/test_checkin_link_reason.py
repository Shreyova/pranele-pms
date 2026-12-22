"""A check-in link that can't be used tells the guest why, not just "not valid"."""

from __future__ import annotations

import frappe
from frappe.utils import add_days, nowdate

from kamra.public_api import precheckin_info
from kamra.tests.audit_fixtures import (PROP_A, AuditTestCase, make_guest,
                                        make_property, make_reservation, make_room_type)


class TestCheckinLinkReason(AuditTestCase):
	def setUp(self):
		super().setUp()
		make_property(PROP_A)
		rt = make_room_type(PROP_A)
		tomorrow = add_days(nowdate(), 1)
		self.res = make_reservation(PROP_A, rt, tomorrow, add_days(tomorrow, 1),
		                            guest=make_guest(phone="+919800000002"))
		self.token = frappe.db.get_value("Reservation", self.res.name, "precheckin_token")
		frappe.set_user("Guest")  # nosemgrep: frappe-setuser -- acting as the guest opening the link

	def tearDown(self):
		frappe.set_user("Administrator")  # nosemgrep: frappe-setuser -- test fixture teardown
		super().tearDown()

	def _error(self) -> str:
		with self.assertRaises(frappe.ValidationError) as cm:
			precheckin_info(self.token)
		return str(cm.exception)

	def test_a_confirmed_booking_opens(self):
		self.assertTrue(precheckin_info(self.token))

	def test_a_checked_out_stay_says_it_has_ended(self):
		frappe.db.set_value("Reservation", self.res.name, "status", "Checked Out")
		self.assertIn("has ended", self._error())

	def test_a_cancelled_booking_says_so(self):
		frappe.db.set_value("Reservation", self.res.name, "status", "Cancelled")
		self.assertIn("was cancelled", self._error())

	def test_a_replaced_link_points_to_the_newer_one(self):
		frappe.db.set_value("Reservation", self.res.name, "precheckin_token",
		                    frappe.generate_hash(length=32))
		self.assertIn("replaced by a newer one", self._error())

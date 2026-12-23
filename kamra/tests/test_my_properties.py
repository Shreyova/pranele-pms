"""my_properties feeds the app's header and picks the menu: each property's
kind, and - only when asked - how many rooms it has."""

import frappe

from kamra.api import my_properties
from kamra.tests.audit_fixtures import (
	PROP_A,
	PROP_B,
	AuditTestCase,
	ensure_user,
	make_property,
	make_room,
	make_room_type,
)


class MyPropertiesTest(AuditTestCase):
	properties = (PROP_A, PROP_B)

	def setUp(self):
		super().setUp()
		for prop in (PROP_A, PROP_B):
			make_property(prop)
		rt = make_room_type(PROP_A)
		for number in ("MP1", "MP2"):
			make_room(PROP_A, rt, number)

	def rows(self, **kwargs):
		return {p["name"]: p for p in my_properties(**kwargs)}

	def test_kind_and_rooms(self):
		frappe.db.set_value("Property", PROP_B, "property_kind", "Short Term Rental")
		rows = self.rows(with_rooms=1)
		self.assertEqual(rows[PROP_A]["property_kind"], "Hotel")
		self.assertEqual(rows[PROP_B]["property_kind"], "Short Term Rental")
		for prop in (PROP_A, PROP_B):
			self.assertEqual(rows[prop]["rooms"], frappe.db.count("Room", {"property": prop}))
		self.assertGreaterEqual(rows[PROP_A]["rooms"], 2)

	def test_logo_for_the_header(self):
		frappe.db.set_value("Property", PROP_A, "logo_url", "/files/mp-logo.png")
		rows = self.rows()
		self.assertEqual(rows[PROP_A]["logo_url"], "/files/mp-logo.png")
		self.assertFalse(rows[PROP_B]["logo_url"])

	def test_rooms_only_when_asked(self):
		self.assertNotIn("rooms", self.rows()[PROP_A])

	def test_restricted_user_gets_only_their_property(self):
		user = ensure_user("mp.desk@example.com", ["Front Desk"])
		frappe.get_doc({"doctype": "User Permission", "user": user, "allow": "Property",
		                "for_value": PROP_A}).insert(ignore_permissions=True)
		frappe.set_user(user)  # nosemgrep: frappe-setuser -- the staff persona; tearDown restores Administrator
		self.assertEqual(set(self.rows(with_rooms=1)), {PROP_A})

"""The guest list and the guest profile: what counts as a stay."""

from __future__ import annotations

from kamra import api
from kamra.tests.audit_fixtures import (
	PROP_A,
	TODAY,
	AuditTestCase,
	d,
	make_guest,
	make_property,
	make_reservation,
	make_room,
	make_room_type,
)


class GuestListTestCase(AuditTestCase):
	properties = (PROP_A,)

	def setUp(self):
		super().setUp()
		make_property(PROP_A, business_date=TODAY)
		self.rt = make_room_type(PROP_A, "STD", base_price=1000)
		self.room = make_room(PROP_A, self.rt, "101")
		self.guest = make_guest("UT Regular")

	def book(self, start, end, status, **kw):
		return make_reservation(PROP_A, self.rt, d(start), d(end), status, guest=self.guest, **kw)

	def row(self):
		return next(g for g in api.guests_with_stats("UT Regular") if g.name == self.guest)

	def test_last_stay_is_the_last_time_the_guest_stayed(self):
		self.book(-30, -28, "Checked Out")
		self.book(-10, -9, "Cancelled")
		self.book(20, 22, "Confirmed")
		row = self.row()
		self.assertEqual((row.bookings, row.stays), (3, 1))
		self.assertEqual(str(row.last_stay), str(d(-30)))

	def test_a_guest_who_only_booked_never_stayed(self):
		self.book(20, 22, "Confirmed")
		self.assertIsNone(self.row().last_stay)

	def test_the_profile_names_the_room_and_its_type(self):
		self.book(-30, -28, "Checked Out", room=self.room)
		stay = api.guest_journey(self.guest)["reservations"][0]
		self.assertEqual(stay.room_number, "101")
		self.assertTrue(stay.room_type_name)

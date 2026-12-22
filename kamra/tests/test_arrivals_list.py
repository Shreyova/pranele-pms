"""The Arrivals list tells the desk who matters and when they come: VIP,
group, flagged late, and the time the guest gave."""

import frappe

from kamra.api import front_desk_snapshot
from kamra.tests.audit_fixtures import (
	PROP_A,
	TODAY,
	AuditTestCase,
	d,
	make_property,
	make_reservation,
	make_room_type,
)


class ArrivalsListTestCase(AuditTestCase):
	properties = (PROP_A,)

	def setUp(self):
		super().setUp()
		make_property(PROP_A)
		self.room_type = make_room_type(PROP_A)

	def arrival(self, **values):
		res = make_reservation(PROP_A, self.room_type, TODAY, d(1))
		if values:
			frappe.db.set_value("Reservation", res.name, values)
		return res

	def row(self, res):
		return next(r for r in front_desk_snapshot(PROP_A, TODAY)["arrivals"] if r.name == res.name)

	def test_plain_arrival(self):
		row = self.row(self.arrival())
		self.assertEqual((row.vip, row.late_arrival, row.group_booking, row.eta), (0, 0, None, None))

	def test_vip_guest(self):
		res = self.arrival()
		frappe.db.set_value("Guest", res.guest, "vip", 1)
		row = self.row(res)
		self.assertEqual(row.vip, 1)
		self.assertNotIn("guest", row)

	def test_time_the_guest_gave_comes_before_the_planned_one(self):
		planned = self.arrival(planned_check_in_time="10:00:00")
		told = self.arrival(planned_check_in_time="10:00:00", eta="late night", late_arrival=1)
		self.assertEqual(self.row(planned).eta, "10:00")
		self.assertEqual((self.row(told).eta, self.row(told).late_arrival), ("late night", 1))

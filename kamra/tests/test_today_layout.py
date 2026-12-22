"""The built-in Today is the simple one, and a layout saved before a panel
existed keeps the choices it was saved with."""

from frappe.tests import UnitTestCase

from kamra.today_layout import DEFAULT_LAYOUT, WIDGETS, normalize


class TodayLayoutTestCase(UnitTestCase):
	def test_built_in_layout_is_simple_and_complete(self):
		layout = normalize(DEFAULT_LAYOUT)
		placed = layout["top"] + layout["left"] + layout["right"]
		self.assertEqual(sorted(placed), sorted(WIDGETS))
		self.assertEqual(
			[w for w in placed if w not in layout["hidden"]],
			["kpis", "booking_requests", "arrivals", "departures", "occupancy", "checks"])

	def test_layout_saved_before_the_new_panels(self):
		saved = {
			"top": ["kpis"], "left": ["departures", "arrivals", "booking_requests"],
			"right": ["room_board", "in_house", "housekeeping", "open_tasks"],
			"hidden": ["open_tasks"]}
		layout = normalize(saved)
		self.assertEqual(layout["left"], saved["left"])
		self.assertEqual(layout["right"], [*saved["right"], "occupancy", "checks"])
		self.assertEqual(layout["hidden"], ["more_numbers", "open_tasks"])

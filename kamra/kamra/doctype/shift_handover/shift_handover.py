# Copyright (c) 2026, HeyKoala and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import getdate

from kamra.business_date import assert_transaction_date


class ShiftHandover(Document):
	def autoname(self):
		"""SHIFT-<date>-<shift>, one per hotel. The name is shared by every
		hotel on the site, so one that another hotel has gets the hotel's
		own name after it."""
		if not (self.property and self.shift_date and self.shift):
			return  # validate says which one is missing
		mine = frappe.db.get_value("Shift Handover", {
			"property": self.property, "shift_date": self.shift_date, "shift": self.shift})
		if mine:
			frappe.throw(_("{0} {1} already exists").format(_("Shift Handover"), mine),
			             frappe.DuplicateEntryError)
		name = f"SHIFT-{getdate(self.shift_date)}-{self.shift}"
		self.name = f"{name}-{self.property}" if frappe.db.exists("Shift Handover", name) else name

	def validate(self):
		if self.shift_date and self.property:
			self.shift_date = assert_transaction_date(
				self.property, self.shift_date, label="Date",
			)

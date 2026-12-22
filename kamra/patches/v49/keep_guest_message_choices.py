"""Guest messages moved to one place (Settings, Front Desk, Guest messages).
A hotel keeps what it had chosen: a booking confirmation email it switched off
stays off, and one that sent the check-in link each morning still sends it by
email first."""

import json

import frappe

from kamra.settings import clear_cache, write_kv

OLD_CONFIRMATION = "email_booking_confirmation"


def _has(prop: str, key: str) -> bool:
	return bool(frappe.db.exists("Property Setting", {"property": prop, "setting_key": key}))


def execute():
	for row in frappe.get_all("Property Setting", filters={"setting_key": OLD_CONFIRMATION},
	                          fields=["name", "property", "value"]):
		if not _has(row.property, "msg_confirmation_email"):
			write_kv(row.property, "msg_confirmation_email", int(bool(json.loads(row.value or "0"))))
		frappe.db.delete("Property Setting", {"name": row.name})
	for prop in frappe.get_all("Property", filters={"auto_send_checkin_links": 1}, pluck="name"):
		if not _has(prop, "msg_prearrival_email"):
			write_kv(prop, "msg_prearrival_email", 1)
	clear_cache()

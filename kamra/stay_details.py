"""What the desk's Details panel shows beside a booking: the state of its
room and what has happened on it so far. Read from fields already stored."""

import frappe
from frappe.utils import now_datetime

# a room the next guest can walk into
READY = ("Clean", "Inspected", "Ready")
# the tasks that make a room ready
CLEANING = ("Checkout Clean", "Stayover Clean", "Deep Clean", "Inspection")


def room_state(room: str | None) -> dict | None:
	"""The room's housekeeping status when it is not ready, with the cleaning
	in progress: who has it and when it is due. None when there is nothing to
	warn about."""
	status = frappe.db.get_value("Room", room, "housekeeping_status") if room else None
	if not status or status in READY:
		return None
	task = frappe.db.get_value(
		"Housekeeping Task", {"room": room, "status": "In Progress"},
		["assigned_to_user", "due_by"], as_dict=True, order_by="creation desc")
	return {
		"status": status,
		"cleaning": bool(task),
		"assignee": (frappe.db.get_value("User", task.assigned_to_user, "full_name")
		             if task and task.assigned_to_user else None),
		"due_by": str(task.due_by) if task and task.due_by else None,
	}


def ready_times(rooms: list[str]) -> dict[str, str]:
	"""{room: when its open cleaning is due}, for the rooms that are not ready
	yet. A room with an inspection after the clean is ready at the later of the
	two. A due time that has passed is left out: it promises nothing any more."""
	waiting = frappe.get_all(
		"Room", filters={"name": ("in", rooms), "housekeeping_status": ("not in", READY)},
		pluck="name") if rooms else []
	if not waiting:
		return {}
	due = {}
	for task in frappe.get_all(
			"Housekeeping Task",
			filters={"room": ("in", waiting), "status": ("in", ("Pending", "In Progress")),
			         "task_type": ("in", CLEANING), "due_by": ("is", "set")},
			fields=["room", "due_by"]):
		due[task.room] = max(due.get(task.room, task.due_by), task.due_by)
	now = now_datetime()
	return {room: str(at) for room, at in due.items() if at > now}


def activity(res) -> list[dict]:
	"""Booked, link sent, pre-check-in, payments, arrival and departure -
	newest first. `kind` names the event; the screen words it. A payment is
	kept by its date alone: it counts as that day's last event, short of the
	guest leaving."""
	events = [
		{"kind": "booked", "at": res.creation,
		 "source": (res.channel or res.source) if res.source == "OTA" else res.source},
		{"kind": "link_sent", "at": res.get("precheckin_link_sent")},
		{"kind": "precheckin", "at": res.get("precheckin_on")},
		{"kind": "id_verified", "at": res.get("precheckin_verified_on")},
		{"kind": "checked_in", "at": res.get("actual_check_in")},
		{"kind": "checked_out", "at": res.get("actual_check_out")},
	]
	folios = frappe.get_all(
		"Folio", filters={"reservation": res.name, "folio_type": "Guest"}, pluck="name")
	if folios:
		events += [
			{"kind": "refund" if p.payment_kind == "Refund" else "payment",
			 "at": p.posting_date, "amount": abs(float(p.amount or 0)), "mode": p.mode}
			for p in frappe.get_all(
				"Folio Payment", filters={"parent": ("in", folios), "parenttype": "Folio"},
				fields=["posting_date", "payment_kind", "amount", "mode"])
		]
	events = [e for e in events if e["at"]]
	left = str(res.get("actual_check_out") or "")

	def order(e):
		at = str(e["at"])
		if len(at) > 10:
			return at, 1
		return (left, 0) if left.startswith(at) else (f"{at} 23:59:59", 0)

	events.sort(key=order, reverse=True)
	return [{**e, "at": str(e["at"])[:19]} for e in events]

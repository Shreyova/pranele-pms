"""kamra.whatsapp.thread shows the end of a long conversation, not its start."""

from __future__ import annotations

import frappe
from frappe.utils import add_to_date, now_datetime

from kamra import whatsapp
from kamra.tests.audit_fixtures import PROP_A, AuditTestCase, make_property

NUMBER = "919800089778"


class WhatsAppThreadTestCase(AuditTestCase):
	properties = (PROP_A,)

	def setUp(self):
		super().setUp()
		make_property(PROP_A)

	def message(self, content, minutes_ago, direction="Inbound"):
		doc = frappe.get_doc({
			"doctype": "WhatsApp Message", "property": PROP_A, "direction": direction,
			"message_type": "Text", "content": content,
			"from_number" if direction == "Inbound" else "to_number": NUMBER,
			"status": "Received" if direction == "Inbound" else "Sent",
		}).insert(ignore_permissions=True)
		doc.db_set("creation", add_to_date(now_datetime(), minutes=-minutes_ago), update_modified=False)

	def test_a_long_chat_ends_with_its_newest_message(self):
		# three days ago, then one the guest wrote just now
		for i in range(200):
			self.message(f"old {i}", 3 * 24 * 60 - i, "Outbound" if i % 2 else "Inbound")
		self.message("just now", 1)
		got = whatsapp.thread(PROP_A, NUMBER)
		self.assertEqual([m["content"] for m in got["messages"]],
		                 [f"old {i}" for i in range(1, 200)] + ["just now"])
		self.assertTrue(got["session_open"], "the guest wrote a minute ago")

	def test_a_short_chat_is_whole_and_oldest_first(self):
		self.message("first", 20)
		self.message("second", 10, "Outbound")
		got = whatsapp.thread(PROP_A, NUMBER)
		self.assertEqual([m["content"] for m in got["messages"]], ["first", "second"])

"""Hotels of different owners on one site (strict property scope).

Each hotel's staff must never see another owner's guests, companies or
travel agents. Bookings, folios and the rest are covered by
test_property_scope; these tests cover the records a chain shares
site-wide: guest profiles (matched by phone), companies and travel agents.
"""

from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import add_days, nowdate

from kamra import authz, shared_masters

KUMBASHI = "TEST Iso Kumbashi"
SUBRAHMANYA = "TEST Iso Subrahmanya"
K_USER = "iso.kumbashi@test.local"
S_USER = "iso.subrahmanya@test.local"
PHONE = "+919876501234"

STRICT = {"kamra_strict_property_scope": 1}


def _property(name: str) -> str:
	if not frappe.db.exists("Property", name):
		frappe.get_doc({"doctype": "Property", "property_name": name}).insert(
			ignore_permissions=True)
	return name


def _user(email: str, prop: str) -> None:
	if not frappe.db.exists("User", email):
		frappe.get_doc({
			"doctype": "User", "email": email, "first_name": "Iso",
			"enabled": 1, "user_type": "System User", "send_welcome_email": 0,
			"roles": [{"role": "Hotel Admin"}, {"role": "Front Desk"}],
		}).insert(ignore_permissions=True)
	frappe.db.delete("User Permission", {"user": email, "allow": "Property"})
	frappe.get_doc({"doctype": "User Permission", "user": email,
	                "allow": "Property", "for_value": prop}).insert(ignore_permissions=True)
	frappe.clear_cache(user=email)


def _booking(guest: str | None, prop: str, **links):
	"""An unsaved booking: keep_to_hotel reads only its links and hotel."""
	return frappe.get_doc({
		"doctype": "Reservation", "property": prop, "guest": guest,
		"room_type": "Iso Test", "status": "Confirmed",
		"check_in_date": nowdate(), "check_out_date": add_days(nowdate(), 1),
		**links,
	})


def _stay(guest: str, prop: str) -> str:
	doc = _booking(guest, prop)
	doc.set_new_name()
	doc.db_insert()
	return doc.name


class OwnerIsolationTestCase(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")  # nosemgrep: frappe-setuser -- test fixture setup
		_property(KUMBASHI)
		_property(SUBRAHMANYA)
		_user(K_USER, KUMBASHI)
		_user(S_USER, SUBRAHMANYA)
		self.strict = patch.dict(frappe.conf, STRICT)
		self.strict.start()
		tag = frappe.generate_hash(length=6)
		self.phone = PHONE[:-4] + str(int(tag, 16) % 10000).zfill(4)
		from kamra.api import _find_or_create_guest
		# Subrahmanya books the guest first
		self.s_guest = _find_or_create_guest("Ravi Kumar", self.phone, SUBRAHMANYA)
		_stay(self.s_guest, SUBRAHMANYA)
		frappe.db.set_value("Guest", self.s_guest, "guest_notes", "Subrahmanya's private note")
		self.company = f"Acme Travels {tag}"
		self.s_company = frappe.get_doc({
			"doctype": "Corporate Account", "company_name": self.company,
			"property": SUBRAHMANYA, "credit_allowed": 1,
		}).insert(ignore_permissions=True).name
		self.s_agent = frappe.get_doc({
			"doctype": "Travel Agent", "agent_name": f"Hill Tours {tag}",
			"property": SUBRAHMANYA,
		}).insert(ignore_permissions=True).name

	def tearDown(self):
		self.strict.stop()
		frappe.set_user("Administrator")  # nosemgrep: frappe-setuser -- test fixture teardown

	def as_user(self, email: str):
		frappe.set_user(email)  # nosemgrep: frappe-setuser -- acting as one hotel's staff

	# ── guests ─────────────────────────────────────────────────────────

	def test_new_guest_belongs_to_the_booking_hotel(self):
		self.assertEqual(frappe.db.get_value("Guest", self.s_guest, "property"), SUBRAHMANYA)

	def test_same_phone_at_another_owner_gets_its_own_profile(self):
		from kamra.api import _find_or_create_guest
		k_guest = _find_or_create_guest("Ravi Kumar", self.phone, KUMBASHI)
		self.assertNotEqual(k_guest, self.s_guest)
		self.assertEqual(frappe.db.get_value("Guest", k_guest, "property"), KUMBASHI)
		# and the hotel's own repeat guest is still recognised
		self.assertEqual(_find_or_create_guest("Ravi Kumar", self.phone, KUMBASHI), k_guest)

	def test_other_owners_guest_hidden_everywhere(self):
		from kamra.api import guest_search, guests_with_stats
		self.as_user(K_USER)
		self.assertNotIn(self.s_guest, frappe.get_list("Guest", pluck="name", limit_page_length=0))
		self.assertFalse(frappe.has_permission("Guest", "read", self.s_guest))
		with self.assertRaises(frappe.PermissionError):
			frappe.client.get("Guest", self.s_guest)
		with self.assertRaises(frappe.PermissionError):
			authz.assert_guest_access(self.s_guest)
		self.assertNotIn(self.s_guest, [g.name for g in guest_search("Ravi")])
		self.assertNotIn(self.s_guest, [g.name for g in guests_with_stats()])
		# Subrahmanya's own staff still see it
		self.as_user(S_USER)
		self.assertTrue(frappe.has_permission("Guest", "read", self.s_guest))
		self.assertIn(self.s_guest, [g.name for g in guest_search("Ravi")])

	def test_phone_alert_does_not_reveal_other_owners_guest(self):
		from kamra.api import guest_alert
		frappe.db.set_value("Guest", self.s_guest, {"blacklisted": 1,
		                                            "blacklist_reason": "Damaged room"})
		self.as_user(K_USER)
		out = guest_alert(phone=self.phone)
		self.assertIsNone(out["guest"])
		self.assertFalse(out["blacklisted"])

	def test_booking_cannot_use_other_owners_guest(self):
		with self.assertRaises(frappe.PermissionError):
			shared_masters.keep_to_hotel(_booking(self.s_guest, KUMBASHI))

	def test_first_booking_claims_a_guest_with_no_hotel(self):
		legacy = frappe.get_doc({"doctype": "Guest", "first_name": "Legacy"})
		legacy.insert(ignore_permissions=True)
		frappe.db.set_value("Guest", legacy.name, "property", None)
		shared_masters.keep_to_hotel(_booking(legacy.name, KUMBASHI))
		self.assertEqual(frappe.db.get_value("Guest", legacy.name, "property"), KUMBASHI)
		with self.assertRaises(frappe.PermissionError):
			shared_masters.keep_to_hotel(_booking(legacy.name, SUBRAHMANYA))

	def test_unbooked_guest_without_hotel_shows_only_to_its_maker(self):
		self.as_user(K_USER)
		made = frappe.get_doc({"doctype": "Guest", "first_name": "Walkin"})
		made.flags.ignore_permissions = True
		made.insert()
		# staff of one hotel: the profile is theirs from the start
		self.assertEqual(made.property, KUMBASHI)
		frappe.set_user("Administrator")  # nosemgrep: frappe-setuser -- fixture
		frappe.db.set_value("Guest", made.name, "property", None)
		self.as_user(S_USER)
		self.assertFalse(frappe.has_permission("Guest", "read", made.name))
		self.as_user(K_USER)
		self.assertTrue(frappe.has_permission("Guest", "read", made.name))

	def test_pos_phone_lookup_stays_in_the_outlets_hotel(self):
		from kamra.pos import _guest_by_phone
		self.assertEqual(_guest_by_phone(self.phone, SUBRAHMANYA), self.s_guest)
		self.assertIsNone(_guest_by_phone(self.phone, KUMBASHI))

	# ── companies and travel agents ────────────────────────────────────

	def test_other_owners_company_and_agent_hidden(self):
		self.as_user(K_USER)
		for doctype, name in (("Corporate Account", self.s_company),
		                      ("Travel Agent", self.s_agent)):
			self.assertNotIn(name, frappe.get_list(doctype, pluck="name", limit_page_length=0))
			self.assertFalse(frappe.has_permission(doctype, "read", name), doctype)
		from kamra.api import booking_options
		opts = booking_options(KUMBASHI)
		self.assertNotIn(self.s_company, [c.name for c in opts["companies"]])
		self.assertNotIn(self.s_agent, [a.name for a in opts["travel_agents"]])
		self.as_user(S_USER)
		opts = booking_options(SUBRAHMANYA)
		self.assertIn(self.s_company, [c.name for c in opts["companies"]])

	def test_company_endpoints_refuse_other_owners_company(self):
		from kamra.api import get_billing_rules
		from kamra.credit import company_credit_terms
		self.as_user(K_USER)
		with self.assertRaises(frappe.PermissionError):
			get_billing_rules(self.s_company)
		with self.assertRaises(frappe.PermissionError):
			company_credit_terms(self.s_company, KUMBASHI)

	def test_ota_account_is_the_hotels_own(self):
		from kamra.checkin import _ota_account_for
		self.assertEqual(_ota_account_for(self.company, SUBRAHMANYA)[0], self.s_company)
		self.assertEqual(_ota_account_for(self.company, KUMBASHI), (None, None))

	def test_membership_can_not_be_billed_to_other_owners_company(self):
		from kamra.recreation import _assert_may_bill_company, corporate_accounts
		self.as_user(K_USER)
		self.assertNotIn(self.s_company, [c["name"] for c in corporate_accounts(KUMBASHI)])
		with self.assertRaises(frappe.PermissionError):
			_assert_may_bill_company(self.s_company)
		self.as_user(S_USER)
		self.assertIn(self.s_company, [c["name"] for c in corporate_accounts(SUBRAHMANYA)])

	def test_guest_email_never_links_to_other_owners_guest(self):
		from kamra.guest_email import match_sender
		email = f"ravi.{frappe.generate_hash(length=6)}@test.local"
		frappe.db.set_value("Guest", self.s_guest, "email", email)
		self.assertEqual(match_sender(KUMBASHI, email), (None, None))
		self.assertEqual(match_sender(SUBRAHMANYA, email)[0], self.s_guest)

	def test_other_owners_company_can_not_be_made_tax_exempt(self):
		from kamra.api import set_tax_exempt
		self.as_user(K_USER)
		with self.assertRaises(frappe.PermissionError):
			set_tax_exempt("Corporate Account", self.s_company, 1, "test")

	def test_two_owners_can_each_have_the_same_company_name(self):
		self.as_user(K_USER)
		mine = frappe.get_doc({"doctype": "Corporate Account",
		                       "company_name": self.company}).insert()
		self.assertNotEqual(mine.name, self.s_company)
		self.assertEqual(mine.property, KUMBASHI)  # the user's only hotel
		self.assertEqual(mine.company_name, self.company)

	def test_booking_cannot_use_other_owners_company_or_agent(self):
		k_guest = frappe.get_doc({"doctype": "Guest", "first_name": "K",
		                          "property": KUMBASHI}).insert(ignore_permissions=True).name
		with self.assertRaises(frappe.PermissionError):
			shared_masters.keep_to_hotel(_booking(k_guest, KUMBASHI, company=self.s_company))
		with self.assertRaises(frappe.PermissionError):
			shared_masters.keep_to_hotel(_booking(k_guest, KUMBASHI, travel_agent=self.s_agent))

	def test_staff_cannot_file_a_company_under_another_hotel(self):
		self.as_user(K_USER)
		with self.assertRaises(frappe.PermissionError):
			frappe.get_doc({"doctype": "Corporate Account", "company_name": "Sneaky",
			                "property": SUBRAHMANYA}).insert()


class ChainUnchangedTestCase(IntegrationTestCase):
	"""Strict scope off (one owner's chain): companies, agents and guests
	stay site-wide, as before."""

	def setUp(self):
		frappe.set_user("Administrator")  # nosemgrep: frappe-setuser -- test fixture setup
		_property(KUMBASHI)
		_property(SUBRAHMANYA)
		_user(K_USER, KUMBASHI)
		self.company = frappe.get_doc({
			"doctype": "Corporate Account",
			"company_name": f"Chain Co {frappe.generate_hash(length=6)}",
			"property": SUBRAHMANYA,
		}).insert(ignore_permissions=True).name

	def tearDown(self):
		frappe.set_user("Administrator")  # nosemgrep: frappe-setuser -- test fixture teardown

	def test_chain_staff_see_every_company(self):
		from kamra.api import booking_options, get_billing_rules
		frappe.set_user(K_USER)  # nosemgrep: frappe-setuser -- acting as one hotel's staff
		self.assertIn(self.company, frappe.get_list("Corporate Account", pluck="name",
		                                            limit_page_length=0))
		self.assertIn(self.company, [c.name for c in booking_options(KUMBASHI)["companies"]])
		get_billing_rules(self.company)  # not refused

	def test_chain_guest_is_matched_across_hotels(self):
		from kamra.api import _find_or_create_guest
		phone = "+919876598765"
		first = _find_or_create_guest("Chain Guest", phone, SUBRAHMANYA)
		self.assertEqual(_find_or_create_guest("Chain Guest", phone, KUMBASHI), first)


class GuestFilesAndSupportAccessTestCase(IntegrationTestCase):
	"""Guest files are private however they are uploaded, another hotel's
	staff can't open them, and the platform's own support access is logged
	in the hotel's activity log."""

	def setUp(self):
		frappe.set_user("Administrator")  # nosemgrep: frappe-setuser -- test fixture setup
		_property(KUMBASHI)
		_property(SUBRAHMANYA)
		_user(K_USER, KUMBASHI)
		_user(S_USER, SUBRAHMANYA)
		self.strict = patch.dict(frappe.conf, STRICT)
		self.strict.start()
		self.guest = frappe.get_doc({"doctype": "Guest", "first_name": "Filed",
		                             "property": SUBRAHMANYA}).insert(ignore_permissions=True).name

	def tearDown(self):
		self.strict.stop()
		frappe.flags.support_access_force = False
		frappe.set_user("Administrator")  # nosemgrep: frappe-setuser -- test fixture teardown

	def _upload(self, **extra):
		# the way Desk / upload_file attaches: is_private as the browser sent it
		return frappe.get_doc({
			"doctype": "File", "file_name": f"aadhaar-{frappe.generate_hash(length=6)}.txt",
			"content": b"scan", "is_private": 0,
			"attached_to_doctype": "Guest", "attached_to_name": self.guest,
			"attached_to_field": "id_file", **extra,
		}).insert(ignore_permissions=True)

	def test_public_upload_to_a_guest_becomes_private(self):
		f = self._upload()
		f.reload()
		self.assertEqual(f.is_private, 1)
		self.assertTrue(f.file_url.startswith("/private/files/"), f.file_url)

	def test_other_hotels_staff_cannot_open_the_file(self):
		f = self._upload()
		f.reload()
		frappe.set_user(K_USER)  # nosemgrep: frappe-setuser -- acting as the other hotel's staff
		self.assertFalse(frappe.has_permission("File", "read", f))
		frappe.set_user(S_USER)  # nosemgrep: frappe-setuser -- acting as the guest's hotel
		self.assertTrue(frappe.has_permission("File", "read", f))

	def test_unrelated_public_files_stay_public(self):
		f = frappe.get_doc({"doctype": "File", "file_name": f"room-{frappe.generate_hash(length=6)}.txt",
		                    "content": b"room photo", "is_private": 0}).insert(ignore_permissions=True)
		f.reload()
		self.assertEqual(f.is_private, 0)

	def test_support_access_is_logged_in_the_hotels_activity(self):
		from kamra import support_access
		frappe.flags.support_access_force = True
		frappe.cache.delete_keys("kamra:support_access:")
		before = frappe.db.count("Agent Action Log", {"action_type": "support_access",
		                                             "property": SUBRAHMANYA})
		doc = frappe.get_doc("Guest", self.guest)
		support_access.on_load(doc)
		support_access.on_load(doc)  # once an hour per person, hotel and record
		after = frappe.db.count("Agent Action Log", {"action_type": "support_access",
		                                            "property": SUBRAHMANYA})
		self.assertEqual(after, before + 1)

	def test_hotel_staff_reads_are_not_logged_as_support(self):
		from kamra import support_access
		frappe.flags.support_access_force = True
		frappe.cache.delete_keys("kamra:support_access:")
		before = frappe.db.count("Agent Action Log", {"action_type": "support_access"})
		frappe.set_user(S_USER)  # nosemgrep: frappe-setuser -- the hotel's own staff
		support_access.on_load(frappe.get_doc("Guest", self.guest))
		frappe.set_user("Administrator")  # nosemgrep: frappe-setuser -- verify
		self.assertEqual(frappe.db.count("Agent Action Log", {"action_type": "support_access"}), before)

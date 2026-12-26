"""Pranele branding for what guests and new staff receive by email.

Kept in this one file of our own (like fork_flags.py), so upstream syncs
never conflict here; upstream files only call it.

PRANELE_BLUE is the blue of guest emails and the default booking-page
accent. The staff app has its own: --color-brand-600 in
frontend/src/index.css.
"""

import frappe
from frappe import _

PRANELE_BLUE = "#2563eb"
BRAND_NAME = "Pranele"

# Kamra's old default booking-page accent (and its preset name). A property
# still on it never picked a colour, so it moves to Pranele blue.
OLD_DEFAULT_ACCENTS = ("", "#0f6b54", "Emerald")


def brand_name() -> str:
	"""The name in Frappe's account emails: Website Settings' App Name,
	unless it is still Frappe's own default."""
	name = (frappe.get_website_settings("app_name") or "").strip()
	return name if name and name != "Frappe" else BRAND_NAME


def welcome_email_subject() -> str:
	"""`welcome_email` hook: the subject of the email a new staff account
	gets. Without it Frappe uses the site's name (an internal label)."""
	return _("Welcome to {0}").format(brand_name())


def apply_brand_settings():
	"""Site settings behind Frappe's account emails (welcome, password
	reset). Each is changed only while it still has Frappe's default, so a
	value someone set by hand stays."""
	# "Welcome to Frappe" and the Frappe wordmark at the bottom
	for doctype in ("Website Settings", "System Settings"):
		if (frappe.db.get_single_value(doctype, "app_name") or "").strip() in ("", "Frappe"):
			frappe.db.set_single_value(doctype, "app_name", BRAND_NAME)
	# "Sent via ERPNext" / "Sent via Frappe" under every email
	if not frappe.db.get_single_value("System Settings", "disable_standard_email_footer"):
		frappe.db.set_single_value("System Settings", "disable_standard_email_footer", 1)
		frappe.db.set_default("disable_standard_email_footer", 1)
	frappe.clear_cache()


def move_default_accent_to_blue():
	"""Booking pages still on Kamra's default green accent turn Pranele blue.
	A colour a hotel picked itself stays."""
	for name, accent in frappe.get_all("Property", fields=["name", "brand_accent"], as_list=True):
		if (accent or "").strip() in OLD_DEFAULT_ACCENTS:
			frappe.db.set_value("Property", name, "brand_accent", PRANELE_BLUE,
			                    update_modified=False)

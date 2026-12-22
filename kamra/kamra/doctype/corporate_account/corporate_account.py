# Copyright (c) 2026, HeyKoala and contributors
# For license information, please see license.txt

from frappe.model.document import Document

from kamra import shared_masters


class CorporateAccount(Document):
	def autoname(self):
		self.name = shared_masters.name_for(self, self.company_name)

	def before_insert(self):
		shared_masters.claim_home(self)

	def validate(self):
		shared_masters.keep_home(self)
		from kamra import tax_exempt
		tax_exempt.guard(self)

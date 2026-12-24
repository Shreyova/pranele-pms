export interface RoomTypeAvail {
  room_type: string
  room_type_name: string
  available: number
  adults_capacity: number
  total: number
  per_night: number
}
export interface PropAvail {
  property: string
  property_name: string
  city: string
  available_rooms: number
  from_rate: number
  /** the hotel's own currency: its rates are shown in it */
  currency?: string | null
  currency_symbol: string
  room_types: RoomTypeAvail[]
}
export interface Results {
  check_in_date: string
  check_out_date: string
  nights: number
  adults: number
  children: number
  properties: PropAvail[]
}

/** A trip across properties: ordinary reservations (legs) under one ITN
 * reference. Legs are priced and booked by the server, one per property. */
export interface TripLeg {
  property: string
  property_name: string
  room_type: string
  room_type_name: string
  check_in_date: string
  check_out_date: string
}
export interface QuotedLeg extends TripLeg {
  nights: number
  available: number
  amount_after_tax: number
  currency_symbol: string
  /** the stay's own currency code: its decimals, not the property's */
  currency?: string | null
  advance_percent: number
  advance_due: number
}
export interface ItineraryLeg extends QuotedLeg {
  reservation: string
  city: string | null
  room: string | null
  status: string
  advance_paid: number
  advance_required: number
  deposit_due: number
  cancellation_number: string | null
  cancellation_fee: number
}
export interface Itinerary {
  name: string
  guest_name: string
  phone: string | null
  email: string | null
  status: string
  check_in_date: string | null
  check_out_date: string | null
  created: string
  legs: ItineraryLeg[]
  total: number | null
  advance_paid: number | null
  advance_required: number | null
  advance_due: number | null
  advance_held_cancelled: number | null
}
export interface AdvancePlan {
  amount: number
  currency_symbol: string
  currency?: string | null
  advance_due: number
  unpaid: number
  legs: { reservation: string; property_name: string; check_in_date: string;
    advance_percent: number; advance_due: number; share: number }[]
}
export interface TripRow {
  name: string
  guest_name: string
  status: string
  legs: { reservation: string; property: string; check_in_date: string; check_out_date: string; status: string }[]
}
export interface CancelPreview {
  legs: { reservation: string; property: string; estimated_fee: number; fee_basis: string; currency_symbol: string; currency?: string | null }[]
  not_cancellable: { reservation: string; status: string }[]
  total_fee: number | null
}

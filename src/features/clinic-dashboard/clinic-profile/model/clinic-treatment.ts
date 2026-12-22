import type { OfferDetails } from "./offer-details"

export type MasterTreatment = Readonly<{
  descriptionText: string
  id: string
  name: string
}>

export type ClinicTreatmentOffering = Readonly<{
  active: boolean
  id: string
  offerDetails?: OfferDetails
  price: number
  revision: string
  treatment: MasterTreatment
}>

export type ClinicTreatmentsSnapshot =
  | Readonly<{
      catalogue: readonly MasterTreatment[]
      offerings: readonly ClinicTreatmentOffering[]
      status: "ready"
    }>
  | Readonly<{
      catalogue: readonly []
      offerings: readonly []
      status: "forbidden" | "temporarily-unavailable"
    }>

export type ClinicTreatmentCreateInput = Readonly<{
  offerDetails?: OfferDetails
  price: number
  treatmentId: string
}>

export type ClinicTreatmentUpdateInput = Readonly<{
  active: boolean
  expectedRevision: string
  offerDetails?: OfferDetails
  price: number
}>

export type ClinicTreatmentFormInput = ClinicTreatmentCreateInput &
  Readonly<{
    active: boolean
  }>

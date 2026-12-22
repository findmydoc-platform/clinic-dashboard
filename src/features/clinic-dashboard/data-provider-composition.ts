import "server-only"

import { readControlledProfileScenario } from "./controlled-profile-scenario"
import { isControlledAuthTestMode, isLocalInquiryAcceptanceMode, validateEnvironment } from "@/lib/env"
import { createControlledClinicDashboardReportingProvider } from "./dashboard/server/controlled-reporting"
import { createPayloadClinicDashboardReportingProvider } from "./dashboard/server/payload-reporting"
import type { ClinicDashboardReportingProvider } from "./dashboard/server/reporting-provider"
import { createControlledClinicProfileProvider } from "./clinic-profile/server/controlled-clinic-profile"
import { createControlledClinicGalleryProvider } from "./clinic-profile/server/controlled-clinic-gallery"
import type { ClinicGalleryProvider } from "./clinic-profile/server/clinic-gallery-provider"
import type { ClinicProfileProvider } from "./clinic-profile/server/clinic-profile-provider"
import { createControlledClinicTreatmentProvider } from "./clinic-profile/server/controlled-clinic-treatments"
import type { ClinicTreatmentProvider } from "./clinic-profile/server/clinic-treatment-provider"
import { createControlledDoctorProfileProvider } from "./clinic-profile/server/controlled-doctor-profiles"
import type { DoctorProfileProvider } from "./clinic-profile/server/doctor-profile-provider"
import { createPayloadClinicProfileProvider } from "./clinic-profile/server/payload-clinic-profile"
import { createPayloadClinicGalleryProvider } from "./clinic-profile/server/payload-clinic-gallery"
import { createPayloadDoctorProfileProvider } from "./clinic-profile/server/payload-doctor-profiles"
import { createPayloadClinicTreatmentProvider } from "./clinic-profile/server/payload-clinic-treatments"
import {
  createControlledPatientInquiryAttachmentDraftUpload,
  createControlledPatientInquiryProvider,
} from "./messages/server/controlled-inquiries"
import type {
  PatientInquiryAttachmentDraftUpload,
  PatientInquiryProvider,
} from "./messages/server/patient-inquiry-provider"
import { createPayloadPatientInquiryProvider } from "./messages/server/payload-inquiries"
import { createControlledReviewProvider } from "./reviews/server/controlled-reviews"
import { createPayloadReviewProvider } from "./reviews/server/payload-reviews"
import type { ReviewProvider } from "./reviews/server/review-provider"

import { createControlledNotificationProvider } from "./notifications/server/controlled-notifications"
import { createPayloadNotificationProvider } from "./notifications/server/payload-notifications"
import type { NotificationProvider } from "./notifications/server/notification-provider"

export type ClinicDashboardDataProviders = Readonly<{
  doctors: DoctorProfileProvider
  gallery: ClinicGalleryProvider
  inquiries: PatientInquiryProvider
  inquiryAttachmentDraftUpload?: PatientInquiryAttachmentDraftUpload
  profile: ClinicProfileProvider
  reporting: ClinicDashboardReportingProvider
  reviews: ReviewProvider
  treatments: ClinicTreatmentProvider
}>

export function composeClinicDashboardDataProviders(
  accessToken: string,
  clinicId: string,
  environment: Record<string, string | undefined> = process.env,
): ClinicDashboardDataProviders {
  if (!accessToken.trim()) {
    throw new Error("A verified clinic access token is required")
  }
  if (!clinicId.trim()) {
    throw new Error("A verified clinic identity is required")
  }

  const validatedEnvironment = validateEnvironment(environment)
  const controlled = isControlledAuthTestMode(validatedEnvironment)
  const localInquiryAcceptance = isLocalInquiryAcceptanceMode(validatedEnvironment)
  return {
    doctors: controlled
      ? createControlledDoctorProfileProvider(
          clinicId,
          localInquiryAcceptance ? undefined : readControlledProfileScenario(accessToken).scenario,
        )
      : createPayloadDoctorProfileProvider(accessToken, clinicId),
    gallery: controlled
      ? createControlledClinicGalleryProvider(
          clinicId,
          localInquiryAcceptance ? undefined : readControlledProfileScenario(accessToken).scenario,
        )
      : createPayloadClinicGalleryProvider(accessToken, clinicId),
    inquiries:
      controlled && !localInquiryAcceptance
        ? createControlledPatientInquiryProvider(
            clinicId,
            readControlledProfileScenario(accessToken).scenario,
          )
        : createPayloadPatientInquiryProvider(accessToken, clinicId, fetch, validatedEnvironment),
    ...(controlled && !localInquiryAcceptance
      ? {
          inquiryAttachmentDraftUpload: createControlledPatientInquiryAttachmentDraftUpload(
            clinicId,
            readControlledProfileScenario(accessToken).scenario,
          ),
        }
      : {}),
    profile: controlled
      ? createControlledClinicProfileProvider(
          clinicId,
          localInquiryAcceptance ? undefined : readControlledProfileScenario(accessToken).scenario,
        )
      : createPayloadClinicProfileProvider(accessToken, clinicId),
    reporting: controlled
      ? createControlledClinicDashboardReportingProvider(clinicId)
      : createPayloadClinicDashboardReportingProvider(accessToken, clinicId),
    reviews:
      controlled && !localInquiryAcceptance
        ? createControlledReviewProvider(clinicId)
        : createPayloadReviewProvider(accessToken, clinicId),
    treatments: controlled
      ? createControlledClinicTreatmentProvider(
          clinicId,
          localInquiryAcceptance ? undefined : readControlledProfileScenario(accessToken).scenario,
        )
      : createPayloadClinicTreatmentProvider(accessToken, clinicId),
  }
}

export function composeClinicDashboardPersonalNotifications(
  accessToken: string,
  principalId: string,
  clinicIds: readonly string[],
  environment: Record<string, string | undefined> = process.env,
): NotificationProvider {
  if (!accessToken.trim() || !principalId.trim())
    throw new Error("A verified personal clinic session is required")
  const validated = validateEnvironment(environment)
  return isControlledAuthTestMode(validated) && !isLocalInquiryAcceptanceMode(validated)
    ? createControlledNotificationProvider(accessToken, principalId, clinicIds)
    : createPayloadNotificationProvider(accessToken, principalId, fetch, validated)
}

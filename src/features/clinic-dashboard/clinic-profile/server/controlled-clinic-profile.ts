import "server-only"

import {
  clinicProfileCountry,
  clinicProfileWeekdayValues,
  cloneClinicProfileSourceSnapshot,
  type ClinicProfileDraftInput,
  type ClinicProfileOpeningHours,
  type ClinicProfileSnapshot,
  type ClinicProfileSourceFields,
  type PersistentClinicProfileDraft,
  type PublishedClinicProfile,
} from "../model/clinic-profile-source"
import type { ClinicProfileProvider } from "./clinic-profile-provider"

const availableCities = [
  { id: "city-istanbul", name: "Istanbul" },
  { id: "city-ankara", name: "Ankara" },
  { id: "city-izmir", name: "Izmir" },
] as const

const weekdayHours = {
  closesAt: "18:00",
  isClosed: false,
  opensAt: "09:00",
} as const

const initialPublishedProfile = {
  address: {
    city: availableCities[0],
    country: clinicProfileCountry,
    houseNumber: "12",
    street: "Bağdat Avenue",
    zipCode: "34728",
  },
  descriptionText:
    "A multidisciplinary clinic supporting international patients with coordinated treatment planning.",
  name: "Controlled Bosphorus Clinic",
  openingHours: {
    friday: weekdayHours,
    monday: weekdayHours,
    saturday: { closesAt: "", isClosed: true, opensAt: "" },
    sunday: { closesAt: "", isClosed: true, opensAt: "" },
    thursday: weekdayHours,
    tuesday: weekdayHours,
    wednesday: weekdayHours,
  },
  revision: 1,
  supportedLanguages: ["english", "turkish", "german"],
} as const satisfies PublishedClinicProfile

type ControlledClinicProfileState = {
  persistentDraft?: PersistentClinicProfileDraft
  publishedProfile: PublishedClinicProfile
}

function controlledStates() {
  const controlledGlobal = globalThis as typeof globalThis & {
    __findmydocControlledClinicProfiles?: Map<string, ControlledClinicProfileState>
  }
  controlledGlobal.__findmydocControlledClinicProfiles ??= new Map()
  return controlledGlobal.__findmydocControlledClinicProfiles
}

function controlledState(clinicId: string, scenario?: string) {
  const states = controlledStates()
  const stateKey = JSON.stringify([scenario ?? null, clinicId])
  let state = states.get(stateKey)
  if (!state) {
    state = {
      publishedProfile: {
        ...initialPublishedProfile,
        ...(clinicId === "controlled-clinic" || clinicId === "clinic-acceptance"
          ? {}
          : {
              name: "Controlled Ankara Clinic",
              address: {
                ...initialPublishedProfile.address,
                city: availableCities[1],
                street: "Atatürk Avenue",
              },
            }),
      },
    }
    states.set(stateKey, state)
  }
  return state
}

function currentSnapshot(clinicId: string, scenario?: string): ClinicProfileSnapshot {
  const state = controlledState(clinicId, scenario)
  return cloneClinicProfileSourceSnapshot({
    availableCities,
    draft: state.persistentDraft,
    published: state.publishedProfile,
  })
}

function cityForId(cityId: string | undefined) {
  return cityId ? availableCities.find((city) => city.id === cityId) : undefined
}

function fieldsFromDraftInput(input: ClinicProfileDraftInput): ClinicProfileSourceFields | undefined {
  const city = cityForId(input.address.cityId)
  if (input.address.cityId && !city) return undefined

  return {
    address: {
      city,
      country: clinicProfileCountry,
      houseNumber: input.address.houseNumber,
      street: input.address.street,
      zipCode: input.address.zipCode,
    },
    descriptionText: input.descriptionText,
    name: input.name,
    openingHours: input.openingHours,
    supportedLanguages: [...input.supportedLanguages],
    visitInformation: structuredClone(input.visitInformation),
  }
}

function hasValidOpeningHours(openingHours: ClinicProfileOpeningHours | undefined) {
  if (!openingHours) return true

  return clinicProfileWeekdayValues.every((weekday) => {
    const day = openingHours[weekday]
    if (day.isClosed) return day.opensAt === "" && day.closesAt === ""
    return day.opensAt !== "" && day.closesAt !== "" && day.closesAt > day.opensAt
  })
}

function isPublishable(profile: ClinicProfileSourceFields) {
  return (
    profile.name.trim().length > 0 &&
    profile.descriptionText.trim().length > 0 &&
    profile.address.street.trim().length > 0 &&
    profile.address.houseNumber.trim().length > 0 &&
    profile.address.zipCode.trim().length > 0 &&
    profile.address.city !== undefined &&
    profile.supportedLanguages.length > 0 &&
    hasValidOpeningHours(profile.openingHours)
  )
}

export function resetControlledClinicProfileProvider() {
  controlledStates().clear()
}

export function createControlledClinicProfileProvider(
  clinicId: string,
  scenario?: string,
): ClinicProfileProvider {
  return {
    async createDraft(input) {
      const state = controlledState(clinicId, scenario)
      if (state.publishedProfile.revision !== input.expectedPublishedRevision || state.persistentDraft) {
        return { error: "conflict", ok: false }
      }

      const { revision: _publishedRevision, ...publishedFields } = state.publishedProfile
      state.persistentDraft = {
        ...publishedFields,
        basePublishedRevision: state.publishedProfile.revision,
        revision: 1,
      }
      return { ok: true, value: currentSnapshot(clinicId, scenario) }
    },
    async discardDraft(input) {
      const state = controlledState(clinicId, scenario)
      if (!state.persistentDraft) return { error: "not-found", ok: false }
      if (state.persistentDraft.revision !== input.expectedDraftRevision) {
        return { error: "conflict", ok: false }
      }

      state.persistentDraft = undefined
      return { ok: true, value: currentSnapshot(clinicId, scenario) }
    },
    async loadSnapshot() {
      return { ok: true, value: currentSnapshot(clinicId, scenario) }
    },
    async publishDraft(input) {
      const state = controlledState(clinicId, scenario)
      if (!state.persistentDraft) return { error: "not-found", ok: false }
      if (
        state.publishedProfile.revision !== input.expectedPublishedRevision ||
        state.persistentDraft.basePublishedRevision !== input.expectedPublishedRevision ||
        state.persistentDraft.revision !== input.expectedDraftRevision
      ) {
        return { error: "conflict", ok: false }
      }
      if (!isPublishable(state.persistentDraft)) return { error: "invalid-input", ok: false }

      const {
        basePublishedRevision: _baseRevision,
        revision: _draftRevision,
        ...publishedFields
      } = state.persistentDraft
      state.publishedProfile = {
        ...publishedFields,
        revision: state.publishedProfile.revision + 1,
      }
      state.persistentDraft = undefined
      return { ok: true, value: currentSnapshot(clinicId, scenario) }
    },
    async saveDraft(input) {
      const state = controlledState(clinicId, scenario)
      if (!state.persistentDraft) return { error: "not-found", ok: false }
      if (
        state.publishedProfile.revision !== input.expectedPublishedRevision ||
        state.persistentDraft.basePublishedRevision !== input.expectedPublishedRevision ||
        state.persistentDraft.revision !== input.expectedDraftRevision
      ) {
        return { error: "conflict", ok: false }
      }

      const fields = fieldsFromDraftInput({
        ...input.draft,
        visitInformation: input.draft.visitInformation ?? state.persistentDraft.visitInformation,
      })
      if (!fields) return { error: "invalid-input", ok: false }

      state.persistentDraft = {
        ...fields,
        basePublishedRevision: state.persistentDraft.basePublishedRevision,
        revision: state.persistentDraft.revision + 1,
      }
      return { ok: true, value: currentSnapshot(clinicId, scenario) }
    },
  }
}

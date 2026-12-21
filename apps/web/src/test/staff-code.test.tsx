import { COPY } from '@mmi/shared'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PatientFilePage } from '../admin/PatientFilePage'
import { StaffCodeShare } from '../ui/StaffCodeShare'

const snapshot = {
  id: 'snapshot',
  downloadedAt: '2026-12-11T13:40:00.000Z',
  deviceId: 'device-id',
  localSequence: 1,
  profile: {
    id: 'staff-1',
    email: 'ana@hospital.example',
    display_name: 'Ana',
    is_super_admin: false,
    permissions: ['patients.search', 'patients.register', 'patients.print'],
  },
}

const patient = {
  id: 'p1',
  given_names: 'María',
  first_surname: 'López',
  second_surname: null,
  identifier_value: '1234567',
  identifier_complement: '',
  email: null,
  chart: {
    birth_date: '1962-03-14',
    has_disability: false,
    disability_detail: '',
    address: 'Calle 1',
    occupation: 'Comerciante',
    has_glasses: false,
    gender: 'F' as const,
    phone_primary: '70000000',
    phone_secondary: '',
    has_allergies: false,
    allergy_detail: '',
    problem_poor_vision_far: true,
    problem_poor_vision_near: false,
    problem_blindness: false,
    problem_pain: false,
    history_eye_surgery: false,
    history_eye_injury: false,
    history_cataracts: false,
    history_glaucoma: false,
    history_diabetes: false,
    history_high_blood_pressure: false,
    history_other: '',
  },
  local: false,
  localKey: null,
}

const registration = {
  id: 'r1',
  patient_id: 'p1',
  service_day_id: 'd1',
  status: 'active' as const,
  ticket_number: 4,
  version: 1,
  source: 'staff',
  provisional_ref: null,
  local: false,
  localKey: null,
}

const submitMutation = vi.hoisted(() =>
  vi.fn(async () => ({ secret_code: '482193' }))
)

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: {
          session: { user: { id: 'staff-1', email: 'ana@hospital.example' } },
        },
      }),
      signOut: vi.fn(),
    },
  },
}))

vi.mock('../lib/sync', () => ({
  replayQueue: vi.fn(async () => undefined),
  refreshSnapshot: vi.fn(async () => undefined),
  deviceFields: vi.fn(async () => ({
    idempotency_key: '8d8a5c3e-1b7a-4e2d-9c4a-6f0b1d2e3a4c',
    device_id: 'device-id',
    client_timestamp: '2026-12-14T12:00:00.000Z',
  })),
  submitMutation,
}))

vi.mock('../lib/db', () => ({
  db: {
    meta: { get: vi.fn(async () => snapshot) },
    outbox: {
      where: () => ({
        anyOf: () => ({ count: async () => 0 }),
        equals: () => ({ count: async () => 0 }),
      }),
    },
    printOnce: { toArray: vi.fn(async () => []), delete: vi.fn() },
    patients: { get: vi.fn(async () => patient) },
    registrations: {
      where: () => ({
        equals: () => ({
          toArray: async () => [registration],
          filter: () => ({
            first: async () => registration,
          }),
        }),
      }),
      toArray: async () => [registration],
    },
    days: {
      get: vi.fn(async () => ({
        id: 'd1',
        service_date: '2026-12-15',
        capacity: 20,
        status: 'open',
        local: false,
        localKey: null,
      })),
      toArray: async () => [
        {
          id: 'd1',
          service_date: '2026-12-15',
          capacity: 20,
          status: 'open',
          local: false,
          localKey: null,
        },
      ],
    },
  },
}))

describe('staff secret code', () => {
  beforeEach(() => {
    submitMutation.mockClear()
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    })
  })

  it('shows a code for staff to send and does not use the patient photo sentence', () => {
    render(
      <StaffCodeShare
        code='482193'
        phone='70000000'
      />
    )
    expect(screen.getByText('482-193')).toBeInTheDocument()
    expect(screen.getByText(COPY.staffNewCode)).toBeInTheDocument()
    expect(screen.queryByText(COPY.takePhoto)).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Imprimir ahora' })
    ).not.toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Enviar por WhatsApp' })
    expect(link).toHaveAttribute(
      'href',
      expect.stringContaining('https://wa.me/59170000000?text=')
    )
  })

  it('shows a new code on the patient file without putting it on the printed sheet', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/paciente/p1']}>
        <Routes>
          <Route
            path='/admin/paciente/:id'
            element={<PatientFilePage />}
          />
        </Routes>
      </MemoryRouter>
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo código' }))
    expect(await screen.findByText('482-193')).toBeInTheDocument()
    expect(screen.getByText(COPY.staffNewCode)).toBeInTheDocument()
    expect(screen.queryByText(COPY.takePhoto)).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Enviar por WhatsApp' })
    ).toHaveAttribute(
      'href',
      expect.stringContaining('https://wa.me/59170000000?text=')
    )
    const printed = document.querySelector('.sheet')
    expect(printed?.textContent).not.toContain('482-193')
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByText('482-193')).not.toBeInTheDocument()
  })
})

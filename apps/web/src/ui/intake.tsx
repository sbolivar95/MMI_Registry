import {
  HISTORY_CONDITIONS,
  HISTORY_LABELS,
  MAIN_PROBLEM_LABELS,
  MAIN_PROBLEMS,
  ageYears,
  historyConditionsOf,
  historyLabels,
  isRealIsoDate,
  mainProblemsOf,
  problemLabels,
  todayInLaPaz,
  type HistoryCondition,
  type MainProblem,
  type StoredIntake,
} from '@mmi/shared'
import { useState, type ReactNode } from 'react'
import { formatCivilDate } from '../lib/format'
import {
  identityErrors,
  readIdentity,
  type IdentityErrors,
  type IdentityValues,
} from './identity'

export type PersonalValues = IdentityValues & {
  birth_date: string
  gender: '' | 'M' | 'F'
  has_disability: boolean | null
  disability_detail: string
  address: string
  occupation: string
  has_glasses: boolean | null
  phone_primary: string
  phone_secondary: string
  has_allergies: boolean | null
  allergy_detail: string
}

export type VisitValues = {
  main_problems: MainProblem[]
  history: HistoryCondition[]
  history_other: string
  history_other_checked: boolean
}

export type PersonalErrors = IdentityErrors &
  Partial<
    Record<
      | 'birth_date'
      | 'gender'
      | 'has_disability'
      | 'disability_detail'
      | 'address'
      | 'occupation'
      | 'has_glasses'
      | 'phone_primary'
      | 'phone_secondary'
      | 'has_allergies'
      | 'allergy_detail',
      string
    >
  >

export type VisitErrors = Partial<
  Record<'main_problems' | 'history_other', string>
>

function yesNo(form: FormData, name: string): boolean | null {
  const value = String(form.get(name) ?? '')
  if (value === 'yes') return true
  if (value === 'no') return false
  return null
}

function readGender(form: FormData): '' | 'M' | 'F' {
  const value = String(form.get('gender') ?? '')
  return value === 'M' || value === 'F' ? value : ''
}

function known<T extends string>(
  allowed: readonly T[],
  raw: FormDataEntryValue[]
): T[] {
  const set = new Set<string>(allowed)
  return raw.map(String).filter((item): item is T => set.has(item))
}

export function readPersonal(form: FormData): PersonalValues {
  return {
    ...readIdentity(form),
    birth_date: String(form.get('birth_date') ?? ''),
    gender: readGender(form),
    has_disability: yesNo(form, 'has_disability'),
    disability_detail: String(form.get('disability_detail') ?? ''),
    address: String(form.get('address') ?? ''),
    occupation: String(form.get('occupation') ?? ''),
    has_glasses: yesNo(form, 'has_glasses'),
    phone_primary: String(form.get('phone_primary') ?? ''),
    phone_secondary: String(form.get('phone_secondary') ?? ''),
    has_allergies: yesNo(form, 'has_allergies'),
    allergy_detail: String(form.get('allergy_detail') ?? ''),
  }
}

export function readVisit(form: FormData): VisitValues {
  return {
    main_problems: known(MAIN_PROBLEMS, form.getAll('main_problems')),
    history: known(HISTORY_CONDITIONS, form.getAll('history')),
    history_other: String(form.get('history_other') ?? ''),
    history_other_checked: form.get('history_other_checked') === 'yes',
  }
}

export function personalErrors(
  values: PersonalValues,
  options: { requireCedula?: boolean } = {},
): PersonalErrors {
  const errors: PersonalErrors = { ...identityErrors(values, options) }
  if (!values.birth_date) errors.birth_date = 'Escriba la fecha de nacimiento.'
  else if (
    !isRealIsoDate(values.birth_date) ||
    values.birth_date < '1900-01-01' ||
    values.birth_date > todayInLaPaz()
  ) {
    errors.birth_date = 'Revise la fecha de nacimiento.'
  }
  if (values.gender !== 'M' && values.gender !== 'F')
    errors.gender = 'Indique si es masculino o femenino.'
  if (values.has_disability == null)
    errors.has_disability = 'Indique si presenta alguna discapacidad.'
  else if (values.has_disability && !values.disability_detail.trim())
    errors.disability_detail = 'Escriba cuál discapacidad.'
  if (values.disability_detail.trim().length > 240)
    errors.disability_detail = 'La discapacidad escrita es demasiado larga.'
  if (!values.address.trim()) errors.address = 'Escriba la dirección.'
  else if (values.address.trim().length > 240)
    errors.address = 'La dirección es demasiado larga.'
  if (!values.occupation.trim()) errors.occupation = 'Escriba la ocupación.'
  else if (values.occupation.trim().length > 120)
    errors.occupation = 'La ocupación es demasiado larga.'
  if (values.has_glasses == null)
    errors.has_glasses = 'Indique si tiene lentes.'
  if (!values.phone_primary.trim())
    errors.phone_primary = 'Escriba un número de celular.'
  else if (values.phone_primary.trim().length > 40)
    errors.phone_primary = 'El celular es demasiado largo.'
  if (values.phone_secondary.trim().length > 40)
    errors.phone_secondary = 'El segundo celular es demasiado largo.'
  if (values.has_allergies == null)
    errors.has_allergies = 'Indique si tiene alergias.'
  else if (values.has_allergies && !values.allergy_detail.trim())
    errors.allergy_detail = 'Escriba cuáles alergias.'
  if (values.allergy_detail.trim().length > 240)
    errors.allergy_detail = 'Las alergias escritas son demasiado largas.'
  return errors
}

export function visitErrors(values: VisitValues): VisitErrors {
  const errors: VisitErrors = {}
  if (values.main_problems.length === 0)
    errors.main_problems = 'Marque al menos un problema principal.'
  if (values.history_other_checked && !values.history_other.trim())
    errors.history_other = 'Escriba el otro antecedente.'
  if (values.history_other.trim().length > 240)
    errors.history_other = 'El otro antecedente es demasiado largo.'
  return errors
}

export function fromStoredChart(
  identity: {
    given_names: string
    first_surname: string
    second_surname?: string | null
    identifier_value?: string
    identifier_complement?: string
  },
  chart: StoredIntake,
): { personal: PersonalValues; visit: VisitValues } {
  return {
    personal: {
      given_names: identity.given_names,
      first_surname: identity.first_surname,
      second_surname: identity.second_surname ?? '',
      identifier_value: identity.identifier_value ?? '',
      identifier_complement: identity.identifier_complement ?? '',
      birth_date: chart.birth_date,
      gender: chart.gender,
      has_disability: chart.has_disability,
      disability_detail: chart.disability_detail,
      address: chart.address,
      occupation: chart.occupation,
      has_glasses: chart.has_glasses,
      phone_primary: chart.phone_primary,
      phone_secondary: chart.phone_secondary,
      has_allergies: chart.has_allergies,
      allergy_detail: chart.allergy_detail,
    },
    visit: {
      main_problems: mainProblemsOf(chart),
      history: historyConditionsOf(chart),
      history_other: chart.history_other,
      history_other_checked: Boolean(chart.history_other.trim()),
    },
  }
}

export function toRegistrationArgs(
  personal: PersonalValues,
  visit: VisitValues
) {
  if (personal.gender !== 'M' && personal.gender !== 'F') return null
  if (
    personal.has_disability == null ||
    personal.has_glasses == null ||
    personal.has_allergies == null
  )
    return null
  return {
    given_names: personal.given_names.trim(),
    first_surname: personal.first_surname.trim(),
    second_surname: personal.second_surname.trim(),
    identifier_value: personal.identifier_value.trim(),
    identifier_complement: personal.identifier_complement.trim(),
    email: "",
    birth_date: personal.birth_date,
    has_disability: personal.has_disability,
    disability_detail: personal.has_disability
      ? personal.disability_detail.trim()
      : '',
    address: personal.address.trim(),
    occupation: personal.occupation.trim(),
    has_glasses: personal.has_glasses,
    gender: personal.gender,
    phone_primary: personal.phone_primary.trim(),
    phone_secondary: personal.phone_secondary.trim(),
    has_allergies: personal.has_allergies,
    allergy_detail: personal.has_allergies
      ? personal.allergy_detail.trim()
      : '',
    main_problems: visit.main_problems,
    history: visit.history,
    history_other: visit.history_other.trim(),
  }
}

function yesNoDefault(value: boolean | null | undefined): '' | 'yes' | 'no' {
  if (value == null) return ''
  return value ? 'yes' : 'no'
}

function YesNo({
  name,
  legend,
  error,
  detailName,
  detailLabel,
  detailError,
  defaultAnswer,
  defaultDetail,
}: {
  name: string
  legend: string
  error?: string
  detailName?: string
  detailLabel?: string
  detailError?: string
  defaultAnswer?: '' | 'yes' | 'no'
  defaultDetail?: string
}) {
  const [answer, setAnswer] = useState(defaultAnswer ?? '')
  return (
    <fieldset aria-invalid={error ? true : undefined}>
      <legend>{legend}</legend>
      <div className='pair'>
        <label className='choice-row'>
          <input
            type='radio'
            name={name}
            value='yes'
            checked={answer === 'yes'}
            onChange={() => setAnswer('yes')}
          />
          Sí
        </label>
        <label className='choice-row'>
          <input
            type='radio'
            name={name}
            value='no'
            checked={answer === 'no'}
            onChange={() => setAnswer('no')}
          />
          No
        </label>
      </div>
      {error ? <span className='field-error'>{error}</span> : null}
      {detailName && detailLabel ? (
        <div hidden={answer !== 'yes'}>
          <label className='field'>
            <span className='field-label'>{detailLabel}</span>
            <input
              name={detailName}
              defaultValue={defaultDetail ?? ''}
              maxLength={240}
              aria-invalid={detailError ? true : undefined}
            />
            {detailError && answer === 'yes' ? (
              <span className='field-error'>{detailError}</span>
            ) : null}
          </label>
        </div>
      ) : null}
    </fieldset>
  )
}

function BirthDateField({
  defaultValue = '',
  error,
}: {
  defaultValue?: string
  error?: string
}) {
  const [birth, setBirth] = useState(defaultValue)
  const age = ageYears(birth)

  return (
    <label className='field'>
      <span className='field-label'>Fecha de nacimiento</span>
      <input
        name='birth_date'
        type='date'
        autoComplete='bday'
        min='1900-01-01'
        max={todayInLaPaz()}
        value={birth}
        onChange={(event) => setBirth(event.target.value)}
        aria-invalid={error ? true : undefined}
      />
      {age != null ? (
        <span className='field-hint'>
          Edad: {age === 1 ? '1 año' : `${age} años`}
        </span>
      ) : null}
      {error ? <span className='field-error'>{error}</span> : null}
    </label>
  )
}

export function PersonalFields({
  defaults,
  errors = {},
  children,
  cedulaMode = 'edit',
}: {
  defaults?: PersonalValues | null
  errors?: PersonalErrors
  children?: ReactNode
  cedulaMode?: 'edit' | 'locked' | 'hidden'
}) {
  return (
    <section className='form-section'>
      <h2>Datos personales</h2>
      <div className='form-grid'>
        <label className='field'>
          <span className='field-label'>Nombres</span>
          <input
            name='given_names'
            autoComplete='given-name'
            defaultValue={defaults?.given_names ?? ''}
            aria-invalid={errors.given_names ? true : undefined}
          />
          {errors.given_names ? (
            <span className='field-error'>{errors.given_names}</span>
          ) : null}
        </label>
        <label className='field'>
          <span className='field-label'>Primer apellido</span>
          <input
            name='first_surname'
            autoComplete='family-name'
            defaultValue={defaults?.first_surname ?? ''}
            aria-invalid={errors.first_surname ? true : undefined}
          />
          {errors.first_surname ? (
            <span className='field-error'>{errors.first_surname}</span>
          ) : null}
        </label>
        <label className='field'>
          <span className='field-label'>Segundo apellido (si tiene)</span>
          <input
            name='second_surname'
            autoComplete='family-name'
            defaultValue={defaults?.second_surname ?? ''}
          />
        </label>
        <BirthDateField
          defaultValue={defaults?.birth_date ?? ''}
          error={errors.birth_date}
        />
        <fieldset aria-invalid={errors.gender ? true : undefined}>
          <legend>Género</legend>
          <div className='pair'>
            <label className='choice-row'>
              <input
                type='radio'
                name='gender'
                value='M'
                defaultChecked={defaults?.gender === 'M'}
              />
              Masculino
            </label>
            <label className='choice-row'>
              <input
                type='radio'
                name='gender'
                value='F'
                defaultChecked={defaults?.gender === 'F'}
              />
              Femenino
            </label>
          </div>
          {errors.gender ? (
            <span className='field-error'>{errors.gender}</span>
          ) : null}
        </fieldset>
        <label className='field span-all'>
          <span className='field-label'>Dirección</span>
          <input
            name='address'
            autoComplete='street-address'
            maxLength={240}
            defaultValue={defaults?.address ?? ''}
            aria-invalid={errors.address ? true : undefined}
          />
          {errors.address ? (
            <span className='field-error'>{errors.address}</span>
          ) : null}
        </label>
        {cedulaMode === 'hidden' ? (
          <>
            <input type='hidden' name='identifier_value' defaultValue={defaults?.identifier_value ?? ''} />
            <input
              type='hidden'
              name='identifier_complement'
              defaultValue={defaults?.identifier_complement ?? ''}
            />
          </>
        ) : (
          <>
            <label className='field'>
              <span className='field-label'>Cédula de identidad</span>
              <input
                name='identifier_value'
                inputMode='numeric'
                defaultValue={defaults?.identifier_value ?? ''}
                readOnly={cedulaMode === 'locked'}
                aria-invalid={errors.identifier_value ? true : undefined}
              />
              {errors.identifier_value ? (
                <span className='field-error'>{errors.identifier_value}</span>
              ) : null}
            </label>
            <label className='field'>
              <span className='field-label'>Complemento (si tiene)</span>
              <input
                name='identifier_complement'
                defaultValue={defaults?.identifier_complement ?? ''}
                readOnly={cedulaMode === 'locked'}
              />
            </label>
          </>
        )}
        <label className='field'>
          <span className='field-label'>Ocupación</span>
          <input
            name='occupation'
            maxLength={120}
            defaultValue={defaults?.occupation ?? ''}
            aria-invalid={errors.occupation ? true : undefined}
          />
          {errors.occupation ? (
            <span className='field-error'>{errors.occupation}</span>
          ) : null}
        </label>
        <label className='field'>
          <span className='field-label'>Celular</span>
          <input
            name='phone_primary'
            type='tel'
            inputMode='tel'
            autoComplete='tel'
            maxLength={40}
            defaultValue={defaults?.phone_primary ?? ''}
            aria-invalid={errors.phone_primary ? true : undefined}
          />
          {errors.phone_primary ? (
            <span className='field-error'>{errors.phone_primary}</span>
          ) : null}
        </label>
        <label className='field'>
          <span className='field-label'>Segundo celular (si tiene)</span>
          <input
            name='phone_secondary'
            type='tel'
            inputMode='tel'
            autoComplete='tel'
            maxLength={40}
            defaultValue={defaults?.phone_secondary ?? ''}
            aria-invalid={errors.phone_secondary ? true : undefined}
          />
          {errors.phone_secondary ? (
            <span className='field-error'>{errors.phone_secondary}</span>
          ) : null}
        </label>
      </div>
      {children}
    </section>
  )
}

export function MedicalFields({
  personal,
  visit,
  errors = {},
}: {
  personal?: PersonalValues | null
  visit?: VisitValues | null
  errors?: PersonalErrors & VisitErrors
}) {
  return (
    <section className='form-section'>
      <h2>Datos médicos</h2>
      <div className='form-grid'>
        <YesNo
          name='has_disability'
          legend='¿Presenta alguna discapacidad?'
          error={errors.has_disability}
          detailName='disability_detail'
          detailLabel='¿Cuál discapacidad?'
          detailError={errors.disability_detail}
          defaultAnswer={yesNoDefault(personal?.has_disability)}
          defaultDetail={personal?.disability_detail}
        />
        <YesNo
          name='has_glasses'
          legend='¿Tiene lentes?'
          error={errors.has_glasses}
          defaultAnswer={yesNoDefault(personal?.has_glasses)}
        />
        <YesNo
          name='has_allergies'
          legend='¿Tiene alergias?'
          error={errors.has_allergies}
          detailName='allergy_detail'
          detailLabel='¿Cuáles alergias?'
          detailError={errors.allergy_detail}
          defaultAnswer={yesNoDefault(personal?.has_allergies)}
          defaultDetail={personal?.allergy_detail}
        />
        <fieldset
          className='choice-grid span-all'
          aria-invalid={errors.main_problems ? true : undefined}
        >
          <legend>Problema principal</legend>
          <p className='field-hint'>
            Marque al menos uno. Puede marcar más de uno.
          </p>
          {MAIN_PROBLEMS.map((key) => (
            <label
              className='choice-row'
              key={key}
            >
              <input
                type='checkbox'
                name='main_problems'
                value={key}
                defaultChecked={visit?.main_problems.includes(key)}
              />
              {MAIN_PROBLEM_LABELS[key]}
            </label>
          ))}
          {errors.main_problems ? (
            <span className='field-error'>{errors.main_problems}</span>
          ) : null}
        </fieldset>
        <fieldset
          className='choice-grid span-all'
          aria-invalid={errors.history_other ? true : undefined}
        >
          <legend>¿Ha tenido?</legend>
          <p className='field-hint'>
            Marque lo que corresponda. Si no ha tenido ninguno, continúe.
          </p>
          {HISTORY_CONDITIONS.map((key) => (
            <label
              className='choice-row'
              key={key}
            >
              <input
                type='checkbox'
                name='history'
                value={key}
                defaultChecked={visit?.history.includes(key)}
              />
              {HISTORY_LABELS[key]}
            </label>
          ))}
          <label className='choice-row'>
            <input
              type='checkbox'
              name='history_other_checked'
              value='yes'
              defaultChecked={visit?.history_other_checked}
            />
            Otro
          </label>
          <label className='field'>
            <span className='field-label'>¿Cuál otro antecedente?</span>
            <input
              name='history_other'
              maxLength={240}
              defaultValue={visit?.history_other ?? ''}
              aria-invalid={errors.history_other ? true : undefined}
            />
            {errors.history_other ? (
              <span className='field-error'>{errors.history_other}</span>
            ) : null}
          </label>
        </fieldset>
      </div>
    </section>
  )
}

function presentDetail(detail: string): string {
  const text = detail.trim()
  return text ? `Sí. ${text}` : 'Sí'
}

function SummaryList({ rows }: { rows: [string, string][] }) {
  return (
    <dl>
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function IntakeSummary({ chart }: { chart: StoredIntake }) {
  const age = ageYears(chart.birth_date)
  const problems = problemLabels(chart)
  const history = historyLabels(chart)
  const basic: [string, string][] = [
    [
      'Fecha de nacimiento',
      `${formatCivilDate(chart.birth_date)}${age == null ? '' : ` · ${age === 1 ? '1 año' : `${age} años`}`}`,
    ],
    ['Género', chart.gender === 'F' ? 'Femenino' : 'Masculino'],
    ['Dirección', chart.address],
    ['Ocupación', chart.occupation],
    [
      'Celular',
      chart.phone_secondary
        ? `${chart.phone_primary} · ${chart.phone_secondary}`
        : chart.phone_primary,
    ],
  ]

  const medical: [string, string][] = []
  if (chart.has_disability)
    medical.push(['Discapacidad', presentDetail(chart.disability_detail)])
  if (chart.has_glasses) medical.push(['Lentes', 'Sí'])
  if (chart.has_allergies)
    medical.push(['Alergias', presentDetail(chart.allergy_detail)])
  if (problems.length > 0)
    medical.push(['Problema principal', problems.join(', ')])
  if (history.length > 0) medical.push(['Ha tenido', history.join(', ')])

  return (
    <section className='chart-summary'>
      <h2>Ficha de pre-registro</h2>
      <h3>Datos personales</h3>
      <SummaryList rows={basic} />
      {medical.length > 0 ? (
        <>
          <h3>Datos médicos</h3>
          <SummaryList rows={medical} />
        </>
      ) : null}
    </section>
  )
}

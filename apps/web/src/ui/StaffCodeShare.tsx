import {
  COPY,
  formatSecretCode,
  normalizeSecretCode,
  patientCodeMessage,
  whatsappShareUrl,
} from '@mmi/shared'

export function StaffCodeShare({
  code,
  phone,
  patientName,
  onDismiss,
}: {
  code: string
  phone?: string | null
  patientName?: string
  onDismiss?: () => void
}) {
  const grouped = formatSecretCode(normalizeSecretCode(code))
  const href = whatsappShareUrl(patientCodeMessage(grouped), phone)

  return (
    <section
      className='desk-card stack no-print'
      aria-label='Código nuevo'
    >
      <h2>Código nuevo</h2>
      {patientName ? <p>{patientName}</p> : null}
      <p className='secret'>{grouped}</p>
      <p>{COPY.staffNewCode}</p>
      <div className='row'>
        <a
          className='primary'
          href={href}
          target='_blank'
          rel='noreferrer'
        >
          Enviar por WhatsApp
        </a>
        {onDismiss ? (
          <button
            className='secondary'
            type='button'
            onClick={onDismiss}
          >
            Cerrar
          </button>
        ) : null}
      </div>
    </section>
  )
}

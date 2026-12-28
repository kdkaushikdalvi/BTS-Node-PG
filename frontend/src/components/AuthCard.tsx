import type { InputHTMLAttributes, ReactNode } from 'react'
import BrandLogo from './BrandLogo'

interface AuthCardProps {
  eyebrow: string
  title: string
  description: ReactNode
  children?: ReactNode
}

/** Centred card shared by the login, sign-up and password reset pages. */
export default function AuthCard({ eyebrow, title, description, children }: AuthCardProps) {
  return (
    <main className="registration-page">
      <section className="registration-card">
        <div className="registration-brand"><BrandLogo className="registration-brand-logo" /></div>
        <p className="registration-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="registration-description">{description}</p>
        {children}
      </section>
    </main>
  )
}

interface AuthFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  id: string
  label: string
  icon: ReactNode
  onChange: (value: string) => void
}

export function AuthField({ id, label, icon, onChange, ...input }: AuthFieldProps) {
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <div className="registration-input-wrap">
        {icon}
        <input id={id} name={id} required {...input} onChange={(event) => onChange(event.target.value)} />
      </div>
    </>
  )
}

import { fireEvent, render, screen } from '@testing-library/svelte'
import { describe, expect, it } from 'vitest'
import { router } from '../lib/router.svelte'
import Login from './Login.svelte'

describe('Login', () => {
  it('account controls are disabled, "Use without login" navigates home', async () => {
    location.hash = '#/login'
    render(Login)
    expect(screen.getByRole('button', { name: /google/i })).toHaveAttribute('disabled')
    expect(screen.getByRole('button', { name: /passkey/i })).toHaveAttribute('disabled')
    expect(screen.getByLabelText(/password/i)).toHaveAttribute('disabled')
    expect(screen.getByText('Accounts coming soon')).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: 'Use without login' }))
    expect(router.path).toBe('/')
    expect(location.hash).toBe('#/')
  })
})

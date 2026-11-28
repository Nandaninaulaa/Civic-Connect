// @vitest-environment jsdom

globalThis.IS_REACT_ACT_ENVIRONMENT = true

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ResolutionFeedbackWidget } from './ResolutionFeedbackWidget'
import { submitCitizenSatisfaction } from '@/firebase/citizenSatisfaction'

vi.mock('@/firebase/citizenSatisfaction', () => ({
  SATISFACTION_RATINGS: ['Satisfied', 'Partially Satisfied', 'Unsatisfied'],
  SATISFACTION_TAGS: ['Prompt', 'Clean Work', 'Delayed', 'Incomplete'],
  submitCitizenSatisfaction: vi.fn(),
}))

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ open, children }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children, ...props }) => (
    <div role="dialog" {...props}>{children}</div>
  ),
  DialogHeader: ({ children }) => <div>{children}</div>,
  DialogTitle: ({ children }) => <h2>{children}</h2>,
  DialogDescription: ({ children }) => <p>{children}</p>,
  DialogFooter: ({ children }) => <div>{children}</div>,
}))

const complaint = {
  id: 'issue-1',
  reportedBy: 'citizen-alice',
  status: 'Resolved',
}

let container
let root

function findButton(label) {
  return [...document.querySelectorAll('button')].find(
    (button) => button.textContent.trim() === label ||
      button.getAttribute('aria-label') === label
  )
}

async function renderWidget(overrides = {}) {
  await act(async () => {
    root.render(
      <ResolutionFeedbackWidget
        issueId="issue-1"
        complaint={{ ...complaint, ...overrides.complaint }}
        userId={overrides.userId ?? 'citizen-alice'}
      />
    )
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('ResolutionFeedbackWidget', () => {
  it('asks the reporting citizen for feedback only after resolution', async () => {
    await renderWidget()
    expect(container.textContent).toContain(
      'Was this issue resolved satisfactorily by the municipal team?'
    )
    expect(findButton('Share feedback')).not.toBeNull()

    await act(async () => {
      root.render(
        <ResolutionFeedbackWidget
          issueId="issue-1"
          complaint={{ ...complaint, status: 'In Progress' }}
          userId="citizen-alice"
        />
      )
    })
    expect(container.querySelector('[data-testid="resolution-feedback-widget"]')).toBeNull()
  })

  it('does not render for a non-reporter', async () => {
    await renderWidget({ userId: 'citizen-bob' })
    expect(container.firstChild).toBeNull()
  })

  it('shows a locked stamp for a persisted satisfaction submission', async () => {
    await renderWidget({
      complaint: {
        satisfactionFeedback: {
          rating: 'Partially Satisfied',
          tags: ['Delayed'],
          submittedBy: 'citizen-alice',
        },
      },
    })

    expect(container.querySelector('[data-testid="resolution-feedback-submitted"]')).not.toBeNull()
    expect(container.textContent).toContain('Partially Satisfied')
    expect(container.textContent).toContain('Delayed')
    expect(container.textContent).not.toContain('Share feedback')
  })

  it('preserves existing five-star feedback and does not ask the citizen twice', async () => {
    await renderWidget({
      complaint: {
        feedback: { rating: 5, tags: ['Quick response'] },
      },
    })

    expect(container.querySelector('[data-testid="resolution-feedback-legacy"]')).not.toBeNull()
    expect(container.textContent).toContain('5/5 stars')
    expect(container.textContent).toContain('Quick response')
    expect(container.textContent).not.toContain('Share feedback')
  })

  it('shows an optimistic pending state and a locked stamp after the transaction succeeds', async () => {
    let resolveSave
    submitCitizenSatisfaction.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSave = resolve })
    )

    await renderWidget()
    await act(async () => findButton('Share feedback').click())
    await act(async () => findButton('Satisfied').click())
    await act(async () => findButton('Prompt').click())
    await act(async () => findButton('Submit feedback').click())

    expect(container.querySelector('[data-testid="satisfaction-optimistic-state"]')?.textContent)
      .toContain('Submitting satisfied feedback')

    await act(async () => resolveSave({ rating: 'Satisfied', tags: ['Prompt'] }))

    expect(container.querySelector('[data-testid="resolution-feedback-submitted"]')).not.toBeNull()
    expect(container.textContent).toContain('Satisfied')
    expect(container.textContent).toContain('Prompt')
    expect(container.textContent).not.toContain('Share feedback')
  })

  it('rolls back the optimistic state and keeps the selection when the write is rejected', async () => {
    submitCitizenSatisfaction.mockRejectedValueOnce(
      Object.assign(new Error('Missing or insufficient permissions'), { code: 'permission-denied' })
    )

    await renderWidget()
    await act(async () => findButton('Share feedback').click())
    await act(async () => findButton('Unsatisfied').click())
    await act(async () => findButton('Submit feedback').click())

    expect(container.querySelector('[data-testid="satisfaction-optimistic-state"]')).toBeNull()
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('does not have permission')
    expect(findButton('Unsatisfied')?.getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelector('[role="dialog"]')).not.toBeNull()
  })

  it('communicates an offline failure without showing a submitted badge', async () => {
    submitCitizenSatisfaction.mockRejectedValueOnce(
      Object.assign(new Error('Offline'), { code: 'unavailable' })
    )

    await renderWidget()
    await act(async () => findButton('Share feedback').click())
    await act(async () => findButton('Partially Satisfied').click())
    await act(async () => findButton('Submit feedback').click())

    expect(container.querySelector('[role="alert"]')?.textContent).toContain('offline')
    expect(container.querySelector('[data-testid="resolution-feedback-submitted"]')).toBeNull()
  })
})

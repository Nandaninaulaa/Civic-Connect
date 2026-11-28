import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { submitCitizenSatisfaction } from './citizenSatisfaction'

const mocks = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'citizen-alice' } },
  doc: vi.fn(() => 'issues/issue-1'),
  get: vi.fn(),
  update: vi.fn(),
  run: vi.fn(),
  serverTimestamp: vi.fn(() => 'server-time'),
}))

vi.mock('./services', () => ({ auth: mocks.auth, db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: mocks.doc,
  runTransaction: mocks.run,
  serverTimestamp: mocks.serverTimestamp,
}))

const complaint = {
  reportedBy: 'citizen-alice',
  status: 'Resolved',
}
const input = {
  rating: 'Satisfied',
  tags: ['Prompt', 'Clean Work'],
}

beforeEach(() => {
  mocks.auth.currentUser = { uid: 'citizen-alice' }
  mocks.get.mockResolvedValue({
    exists: () => true,
    data: () => complaint,
  })
  mocks.update.mockReset()
  mocks.doc.mockClear()
  mocks.serverTimestamp.mockClear()
  mocks.run.mockImplementation(async (_db, callback) =>
    callback({ get: mocks.get, update: mocks.update })
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('citizen satisfaction feedback', () => {
  it('writes the selected rating and tags atomically to the complaint metadata', async () => {
    const result = await submitCitizenSatisfaction('issue-1', input)

    expect(result).toEqual({
      rating: 'Satisfied',
      tags: ['Prompt', 'Clean Work'],
      submittedBy: 'citizen-alice',
    })
    expect(mocks.doc).toHaveBeenCalledWith({}, 'issues', 'issue-1')
    expect(mocks.get).toHaveBeenCalledWith('issues/issue-1')
    expect(mocks.update).toHaveBeenCalledWith('issues/issue-1', {
      satisfactionFeedback: {
        rating: 'Satisfied',
        tags: ['Prompt', 'Clean Work'],
        submittedBy: 'citizen-alice',
        submittedAt: 'server-time',
      },
      updatedAt: 'server-time',
    })
  })

  it.each([
    [{ ...complaint, reportedBy: 'citizen-bob' }, 'Only the citizen'],
    [{ ...complaint, status: 'In Progress' }, 'only after the complaint is resolved'],
    [{ ...complaint, satisfactionFeedback: { rating: 'Unsatisfied' } }, 'already been submitted'],
    [{ ...complaint, feedback: { rating: 5 } }, 'Feedback has already been submitted'],
  ])('rejects ineligible complaints before writing', async (currentComplaint, message) => {
    mocks.get.mockResolvedValueOnce({
      exists: () => true,
      data: () => currentComplaint,
    })

    await expect(submitCitizenSatisfaction('issue-1', input)).rejects.toThrow(message)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('requires authentication and validates rating and tags before a transaction', async () => {
    await expect(
      submitCitizenSatisfaction('issue-1', { ...input, rating: 'Excellent' })
    ).rejects.toThrow('valid satisfaction rating')
    await expect(
      submitCitizenSatisfaction('issue-1', { ...input, tags: ['Prompt', 'Prompt'] })
    ).rejects.toThrow('valid feedback tags')
    await expect(
      submitCitizenSatisfaction('issue-1', { ...input, tags: ['Unknown'] })
    ).rejects.toThrow('valid feedback tags')

    mocks.auth.currentUser = null
    await expect(submitCitizenSatisfaction('issue-1', input)).rejects.toThrow('Sign in')
    expect(mocks.run).not.toHaveBeenCalled()
  })

  it('uses an offline fallback without trying to contact Firestore', async () => {
    vi.stubGlobal('navigator', { onLine: false })

    await expect(submitCitizenSatisfaction('issue-1', input)).rejects.toMatchObject({
      code: 'unavailable',
    })
    expect(mocks.run).not.toHaveBeenCalled()
  })

  it('propagates Firestore permission failures instead of reporting a false success', async () => {
    const failure = Object.assign(new Error('Missing or insufficient permissions'), {
      code: 'permission-denied',
    })
    mocks.run.mockRejectedValueOnce(failure)

    await expect(submitCitizenSatisfaction('issue-1', input)).rejects.toBe(failure)
  })

  it('rejects when the sign-in session changes during the transaction', async () => {
    mocks.run.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => {
          mocks.auth.currentUser = { uid: 'someone-else' }
          return { exists: () => true, data: () => complaint }
        },
        update: mocks.update,
      })
    )

    await expect(submitCitizenSatisfaction('issue-1', input)).rejects.toThrow(
      'sign-in session changed'
    )
    expect(mocks.update).not.toHaveBeenCalled()
  })
})

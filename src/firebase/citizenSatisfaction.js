import { doc, runTransaction, serverTimestamp } from 'firebase/firestore'
import { auth, db } from './services'

export const SATISFACTION_RATINGS = [
  'Satisfied',
  'Partially Satisfied',
  'Unsatisfied',
]

export const SATISFACTION_TAGS = [
  'Prompt',
  'Clean Work',
  'Delayed',
  'Incomplete',
]

export function assertCitizenSatisfactionEligible(complaint, uid) {
  if (!uid || complaint?.reportedBy !== uid) {
    throw new Error('Only the citizen who filed this complaint can submit feedback.')
  }
  if (complaint.status !== 'Resolved') {
    throw new Error('Feedback is available only after the complaint is resolved.')
  }
  if (complaint.satisfactionFeedback || complaint.feedback) {
    throw new Error('Feedback has already been submitted.')
  }
}

export async function submitCitizenSatisfaction(issueId, { rating, tags = [] }) {
  if (typeof issueId !== 'string' || !issueId.trim()) {
    throw new Error('A valid complaint is required to submit feedback.')
  }

  const session = auth.currentUser
  const uid = session?.uid
  if (!uid) throw new Error('Sign in to leave feedback.')

  if (!SATISFACTION_RATINGS.includes(rating)) {
    throw new Error('Choose a valid satisfaction rating.')
  }
  if (
    !Array.isArray(tags) ||
    tags.length > SATISFACTION_TAGS.length ||
    tags.some((tag) => !SATISFACTION_TAGS.includes(tag)) ||
    new Set(tags).size !== tags.length
  ) {
    throw new Error('Choose valid feedback tags.')
  }

  if (globalThis.navigator?.onLine === false) {
    throw Object.assign(
      new Error('You are offline. Reconnect before submitting feedback.'),
      { code: 'unavailable' },
    )
  }

  const issueRef = doc(db, 'issues', issueId)

  return runTransaction(db, async (transaction) => {
    if (auth.currentUser !== session) {
      throw new Error('Your sign-in session changed. Sign in again and retry.')
    }

    const snapshot = await transaction.get(issueRef)
    if (!snapshot.exists()) throw new Error('This complaint no longer exists.')

    const complaint = snapshot.data()
    assertCitizenSatisfactionEligible(complaint, uid)

    if (auth.currentUser !== session) {
      throw new Error('Your sign-in session changed. Sign in again and retry.')
    }

    const satisfactionFeedback = {
      rating,
      tags: [...tags],
      submittedBy: uid,
      submittedAt: serverTimestamp(),
    }

    transaction.update(issueRef, {
      satisfactionFeedback,
      updatedAt: serverTimestamp(),
    })

    return { rating, tags: [...tags], submittedBy: uid }
  })
}

import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  CircleAlert,
  Frown,
  LockKeyhole,
  Meh,
  ShieldCheck,
  Smile,
  Sparkles,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  SATISFACTION_RATINGS,
  SATISFACTION_TAGS,
  submitCitizenSatisfaction,
} from '@/firebase/citizenSatisfaction'

const RATING_OPTIONS = [
  {
    value: 'Satisfied',
    description: 'The issue was resolved properly.',
    Icon: Smile,
    selectedClass:
      'border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-200 dark:border-emerald-400 dark:bg-emerald-950/50 dark:text-emerald-100 dark:ring-emerald-900',
  },
  {
    value: 'Partially Satisfied',
    description: 'Some work remains to be done.',
    Icon: Meh,
    selectedClass:
      'border-amber-500 bg-amber-50 text-amber-950 ring-2 ring-amber-200 dark:border-amber-400 dark:bg-amber-950/50 dark:text-amber-100 dark:ring-amber-900',
  },
  {
    value: 'Unsatisfied',
    description: 'The issue has not been fixed.',
    Icon: Frown,
    selectedClass:
      'border-rose-500 bg-rose-50 text-rose-950 ring-2 ring-rose-200 dark:border-rose-400 dark:bg-rose-950/50 dark:text-rose-100 dark:ring-rose-900',
  },
]

function getSubmissionError(error) {
  const code = String(error?.code || '').toLowerCase()

  if (
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    code === 'unavailable' ||
    code === 'network-request-failed'
  ) {
    return "You're offline. Reconnect to the internet and try submitting your feedback again."
  }
  if (code === 'permission-denied') {
    return 'Your feedback could not be saved because this account does not have permission to update this complaint. Refresh the page and try again.'
  }
  if (code === 'unauthenticated') {
    return 'Your sign-in has expired. Sign in again before submitting feedback.'
  }
  return error?.message || "We couldn't save your feedback. Please try again."
}

function SubmittedStamp({ feedback }) {
  return (
    <section
      aria-label="Submitted resolution satisfaction"
      aria-live="polite"
      data-testid="resolution-feedback-submitted"
      className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-4 shadow-sm dark:border-emerald-900/60 dark:from-emerald-950/40 dark:via-gray-900 dark:to-teal-950/30"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/70 dark:text-emerald-300">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">
              Thank you for your feedback
            </p>
            <p className="text-xs text-emerald-800/80 dark:text-emerald-200/80">
              Your response has been saved to this complaint.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-white/80 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-gray-900/70 dark:text-emerald-200">
          <LockKeyhole className="h-3 w-3" aria-hidden="true" />
          Submitted
        </span>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-bold text-white dark:bg-emerald-600">
          {feedback.rating}
        </span>
        {feedback.tags?.map((tag) => (
          <span
            key={tag}
            className="rounded-full border border-emerald-200 bg-white/70 px-2.5 py-1 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-gray-900/60 dark:text-emerald-100"
          >
            {tag}
          </span>
        ))}
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-[11px] text-emerald-800/70 dark:text-emerald-200/70">
        <LockKeyhole className="h-3 w-3" aria-hidden="true" />
        This response is locked and cannot be edited.
      </p>
    </section>
  )
}

function LegacyFeedbackStamp({ feedback }) {
  return (
    <section
      aria-label="Previously submitted resolution feedback"
      data-testid="resolution-feedback-legacy"
      className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/25"
    >
      <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
        Feedback already on file
      </div>
      {Number.isFinite(feedback.rating) && (
        <p className="mt-2 text-sm text-emerald-900 dark:text-emerald-100">
          Your previous rating: <strong>{feedback.rating}/5 stars</strong>
        </p>
      )}
      {feedback.tags?.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {feedback.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-emerald-200 bg-white/70 px-2.5 py-1 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-gray-900/60 dark:text-emerald-100"
            >
              {tag}
            </span>
          ))}
        </div>
      )}
      {feedback.comment && (
        <p className="mt-3 whitespace-pre-wrap break-words text-sm text-emerald-900 dark:text-emerald-100">
          {feedback.comment}
        </p>
      )}
      <p className="mt-2 text-xs text-emerald-800/80 dark:text-emerald-200/80">
        Your earlier response is preserved; you won't be asked to submit again.
      </p>
    </section>
  )
}

export function ResolutionFeedbackWidget({ issueId, complaint, userId }) {
  const [isOpen, setIsOpen] = useState(false)
  const [rating, setRating] = useState('')
  const [tags, setTags] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [savedFeedback, setSavedFeedback] = useState(null)
  const [optimisticFeedback, setOptimisticFeedback] = useState(null)
  const pending = useRef(false)

  useEffect(() => {
    if (complaint?.satisfactionFeedback) {
      setSavedFeedback(complaint.satisfactionFeedback)
    }
  }, [complaint?.satisfactionFeedback])

  if (
    complaint?.status !== 'Resolved' ||
    !userId ||
    complaint?.reportedBy !== userId
  ) {
    return null
  }

  const submittedFeedback =
    savedFeedback || complaint.satisfactionFeedback || null

  // Preserve feedback already collected by the existing five-star flow.
  if (!submittedFeedback && complaint.feedback) {
    return <LegacyFeedbackStamp feedback={complaint.feedback} />
  }
  if (submittedFeedback) {
    return <SubmittedStamp feedback={submittedFeedback} />
  }

  const toggleTag = (tag) => {
    setTags((current) =>
      current.includes(tag)
        ? current.filter((item) => item !== tag)
        : [...current, tag],
    )
  }

  const handleSubmit = async () => {
    if (pending.current || !SATISFACTION_RATINGS.includes(rating)) return

    pending.current = true
    setSaving(true)
    setError('')
    setOptimisticFeedback({ rating, tags: [...tags] })

    try {
      await submitCitizenSatisfaction(issueId, { rating, tags })
      setSavedFeedback({
        rating,
        tags: [...tags],
        submittedBy: userId,
      })
      setIsOpen(false)
    } catch (failure) {
      setError(getSubmissionError(failure))
      setOptimisticFeedback(null)
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  return (
    <>
      <section
        aria-labelledby="resolution-feedback-heading"
        data-testid="resolution-feedback-widget"
        className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50 p-4 shadow-sm dark:border-amber-900/50 dark:from-amber-950/35 dark:via-gray-900 dark:to-orange-950/20 sm:p-5"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-amber-950 shadow-sm dark:bg-amber-500">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3
                id="resolution-feedback-heading"
                className="text-sm font-bold text-gray-950 dark:text-white"
              >
                Was this issue resolved satisfactorily by the municipal team?
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
                Share a quick rating and optional tags to help improve local services.
              </p>
            </div>
          </div>
          <Button
            type="button"
            onClick={() => {
              setError('')
              setIsOpen(true)
            }}
            className="shrink-0 gap-2 bg-amber-600 text-white hover:bg-amber-700"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Share feedback
          </Button>
        </div>
      </section>

      <Dialog
        open={isOpen}
        onOpenChange={(nextOpen) => {
          if (!pending.current) setIsOpen(nextOpen)
        }}
      >
        <DialogContent className="max-h-[90dvh] w-[calc(100%_-_2rem)] overflow-y-auto sm:max-w-xl">
          <DialogHeader className="pr-6">
            <DialogTitle>
              Was this issue resolved satisfactorily by the municipal team?
            </DialogTitle>
            <DialogDescription>
              Choose the option that best reflects your experience. Your response can be submitted once.
            </DialogDescription>
          </DialogHeader>

          <fieldset disabled={saving} className="min-w-0 space-y-5">
            <legend className="mb-2 text-sm font-semibold text-gray-900 dark:text-gray-100">
              Your satisfaction
            </legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {RATING_OPTIONS.map(({ value, description, Icon, selectedClass }) => {
                const selected = rating === value
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    aria-label={value}
                    onClick={() => setRating(value)}
                    className={[
                      'flex min-h-28 flex-col items-center justify-center gap-2 rounded-xl border-2 border-gray-200 bg-white p-3 text-center transition hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 dark:border-gray-700 dark:bg-gray-900',
                      selected ? selectedClass : '',
                    ].join(' ')}
                  >
                    <Icon className="h-7 w-7" aria-hidden="true" />
                    <span className="text-sm font-bold">{value}</span>
                    <span className="text-[11px] leading-snug opacity-80">
                      {description}
                    </span>
                  </button>
                )
              })}
            </div>

            <fieldset className="min-w-0">
              <legend className="mb-2 text-sm font-semibold text-gray-900 dark:text-gray-100">
                Quick tags <span className="font-normal text-gray-500">(optional)</span>
              </legend>
              <div className="flex flex-wrap gap-2">
                {SATISFACTION_TAGS.map((tag) => {
                  const selected = tags.includes(tag)
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleTag(tag)}
                      className={[
                        'rounded-full border px-3 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2',
                        selected
                          ? 'border-primary-600 bg-primary-100 text-primary-900 dark:border-primary-400 dark:bg-primary-950 dark:text-primary-100'
                          : 'border-gray-300 bg-white text-gray-700 hover:border-primary-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200',
                      ].join(' ')}
                    >
                      {tag}
                    </button>
                  )
                })}
              </div>
            </fieldset>
          </fieldset>

          {optimisticFeedback && saving && (
            <p
              role="status"
              data-testid="satisfaction-optimistic-state"
              className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800 dark:bg-blue-950/40 dark:text-blue-200"
            >
              Submitting {optimisticFeedback.rating.toLowerCase()} feedback…
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200"
            >
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => setIsOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={saving || !rating}
              onClick={() => void handleSubmit()}
            >
              {saving ? 'Submitting…' : 'Submit feedback'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

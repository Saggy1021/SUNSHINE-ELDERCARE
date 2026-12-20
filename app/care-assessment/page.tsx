import { Button } from '@/components/ui/button'
import { CareAssessmentForm } from '@/components/yoga/care-assessment-form'
import Link from 'next/link'

export default async function CareAssessmentPage({ searchParams }: { searchParams: Promise<{ success?: string }> }) {
  const resolvedSearchParams = await searchParams
  if (resolvedSearchParams.success) {
    return (
      <main className="min-h-screen bg-background pt-28 pb-24">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-2xl text-center">
          <div className="bg-card p-8 sm:p-12 rounded-md shadow-[6px_6px_0_#162850] border-2 border-primary">
            <h1 className="text-3xl font-display font-bold text-primary mb-4">Request Received</h1>
            <p className="text-foreground/75 font-serif mb-8 text-base">
              Thank you for submitting your care requirements. Our care coordination team is reviewing your details and will contact you shortly with a personalized quotation and care plan.
            </p>
            <Link href="/">
              <Button className="bg-gold hover:bg-gold/90 text-primary font-bold shadow-[3px_3px_0_#162850] rounded-md px-6 py-3">
                Return to Homepage
              </Button>
            </Link>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-background pt-28 pb-24">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-3xl">
        <CareAssessmentForm />
      </div>
    </main>
  )
}

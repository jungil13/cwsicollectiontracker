// Supabase Edge Function: financial-integrity-check
// Server-side verification of cash accountability, overdue borrowings, and backup export.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })

    const { data: userData, error: userError } = await supabase.auth.getUser()
    if (userError || !userData.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const [{ data: settings }, { data: ledger }, { data: borrowings }] = await Promise.all([
      supabase.from('system_settings').select('*').eq('id', 1).single(),
      supabase.from('cash_ledger').select('cash_in, cash_out'),
      supabase.from('cash_borrowings').select('id, original_amount, amount_repaid, expected_repayment_date, status'),
    ])

    const openingCash = Number(settings?.opening_cash_balance ?? 0)
    const netLedger = (ledger ?? []).reduce(
      (sum, row) => sum + Number(row.cash_in) - Number(row.cash_out),
      0
    )
    const expectedCashOnHand = Number((openingCash + netLedger).toFixed(2))

    const today = new Date().toISOString().slice(0, 10)
    const overdueBorrowings = (borrowings ?? []).filter(
      (b) =>
        (b.status === 'outstanding' || b.status === 'partially_paid' || b.status === 'overdue') &&
        b.expected_repayment_date < today &&
        Number(b.original_amount) - Number(b.amount_repaid) > 0
    )

    return new Response(
      JSON.stringify({
        verified_at: new Date().toISOString(),
        expected_cash_on_hand: expectedCashOnHand,
        overdue_borrowings_count: overdueBorrowings.length,
        total_overdue_balance: Number(
          overdueBorrowings
            .reduce((s, b) => s + (Number(b.original_amount) - Number(b.amount_repaid)), 0)
            .toFixed(2)
        ),
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})

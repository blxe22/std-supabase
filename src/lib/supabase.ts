import { createClient } from '@supabase/supabase-js'

const supabaseUrl =
  (import.meta.env.VITE_SUPABASE_URL as string) ||
  'https://oqpfcquynlgkonopxyhx.supabase.co'
const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string) ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9xcGZjcXV5bmxna29ub3B4eWh4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY3NzYwMjQsImV4cCI6MjExMjM1MjAyNH0.DhBFDX9CqeE22ADKPZjxCRsoWl7kh6xUG0eoywA5XI0'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

export interface Student {
  sid: number
  sname: string
  phone: string
  image?: string | null
  created_at: string
}

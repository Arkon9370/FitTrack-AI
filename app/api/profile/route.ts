import { NextResponse } from "next/server";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { ProfileSchema, type ProfileFormValues } from "@/lib/validations/schemas";
import { mapProfile } from "@/lib/mappers";
import { DEFAULT_TIME_ZONE } from "@/lib/dates";
import type { Database } from "@/types/database";

type ProfileUpdate = Database["public"]["Tables"]["profiles"]["Update"];

function toRow(values: ProfileFormValues): ProfileUpdate {
  const row: ProfileUpdate = {
    age: values.age,
    gender: values.gender,
    height_cm: values.heightCm,
    current_weight_kg: values.currentWeightKg,
    target_weight_kg: values.targetWeightKg,
    activity_level: values.activityLevel,
    fitness_goal: values.fitnessGoal,
  };
  if (values.timezone !== undefined) row.timezone = values.timezone;
  if (values.displayName !== undefined) row.display_name = values.displayName || null;
  if (values.dietaryPreference !== undefined) row.dietary_preference = values.dietaryPreference;
  if (values.allergies !== undefined) row.allergies = values.allergies || null;
  if (values.injuries !== undefined) row.injuries = values.injuries || null;
  return row;
}

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle();

  if (error) {
    console.error("profile GET error", error);
    return NextResponse.json({ error: "Failed to load profile" }, { status: 500 });
  }

  return NextResponse.json({ profile: data ? mapProfile(data) : null });
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = ProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid profile data", issues: parsed.error.issues }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .insert({
      ...toRow(parsed.data),
      timezone: parsed.data.timezone ?? DEFAULT_TIME_ZONE,
      user_id: user.id, // derived from session, never from the client body
    } as Database["public"]["Tables"]["profiles"]["Insert"])
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: "Your profile already exists." }, { status: 409 });
    }
    console.error("profile POST error", error);
    return NextResponse.json({ error: "Failed to save profile" }, { status: 500 });
  }

  return NextResponse.json({ profile: mapProfile(data) }, { status: 201 });
}

export async function PATCH(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = ProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid profile data", issues: parsed.error.issues }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update(toRow(parsed.data))
    .eq("user_id", user.id) // RLS also enforces this; belt-and-suspenders
    .select("*")
    .maybeSingle();

  if (error) {
    console.error("profile PATCH error", error);
    return NextResponse.json({ error: "Failed to update profile" }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "Complete onboarding first." }, { status: 404 });
  }

  return NextResponse.json({ profile: mapProfile(data) });
}

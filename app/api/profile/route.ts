import { NextResponse } from "next/server";
import { createClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { ProfileSchema } from "@/lib/validations/schemas";
import { mapProfile } from "@/lib/mappers";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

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
    return NextResponse.json(
      { error: "Invalid profile data", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .insert({
      user_id: user.id, // derived from session, never from the client body
      age: parsed.data.age,
      gender: parsed.data.gender,
      height_cm: parsed.data.heightCm,
      current_weight_kg: parsed.data.currentWeightKg,
      target_weight_kg: parsed.data.targetWeightKg,
      activity_level: parsed.data.activityLevel,
      fitness_goal: parsed.data.fitnessGoal,
    })
    .select("*")
    .single();

  if (error) {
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
    return NextResponse.json(
      { error: "Invalid profile data", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({
      age: parsed.data.age,
      gender: parsed.data.gender,
      height_cm: parsed.data.heightCm,
      current_weight_kg: parsed.data.currentWeightKg,
      target_weight_kg: parsed.data.targetWeightKg,
      activity_level: parsed.data.activityLevel,
      fitness_goal: parsed.data.fitnessGoal,
    })
    .eq("user_id", user.id) // RLS also enforces this; belt-and-suspenders
    .select("*")
    .single();

  if (error) {
    console.error("profile PATCH error", error);
    return NextResponse.json({ error: "Failed to update profile" }, { status: 500 });
  }

  return NextResponse.json({ profile: mapProfile(data) });
}

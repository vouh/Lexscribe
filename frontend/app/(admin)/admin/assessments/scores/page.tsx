import type { Metadata } from "next";
import { AssessmentSubmissions } from "@/components/admin/assessment-submissions";

export const metadata: Metadata = { title: "Assessment Scores" };
export default function ScoresPage() { return <AssessmentSubmissions />; }

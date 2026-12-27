import type { Metadata } from "next";
import { QaTaskList } from "@/components/admin/qa-task-list";

export const metadata: Metadata = { title: "QA Analysis" };
export default function QaAnalysisPage() { return <QaTaskList />; }

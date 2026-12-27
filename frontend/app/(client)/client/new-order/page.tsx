import { redirect } from "next/navigation";

export default function NewOrderPage() {
  redirect("/client/orders?new=1");
}

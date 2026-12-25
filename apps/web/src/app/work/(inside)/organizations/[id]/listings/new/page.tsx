import { ActionForm } from "@/ui/form";
import { Back } from "@/ui/kit";
import { createListing } from "../../../../actions";
import { ListingFields } from "../../../../listing-fields";

export default async function NewListing({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="reading">
      <Back href={`/work/organizations/${id}`}>Back to the organization</Back>
      <h1>Write a listing</h1>
      <ActionForm action={createListing.bind(null, id)}>
        <ListingFields />
        <button className="button">Save as a draft</button>
      </ActionForm>
    </div>
  );
}

import { ActionForm } from "@/ui/form";
import { Back } from "@/ui/kit";
import { createListing } from "../../actions";
import { ListingFields } from "../../listing-fields";

export default function NewEditorialListing() {
  return (
    <div className="reading">
      <Back href="/work/editorial">Editors&apos; desk</Back>
      <h1>Add a listing you found</h1>
      <p className="lead">Another editor has to check it. You cannot publish something you wrote.</p>
      <ActionForm action={createListing.bind(null, null)}>
        <ListingFields />
        <button className="button">Save as a draft</button>
      </ActionForm>
    </div>
  );
}

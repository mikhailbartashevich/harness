import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { Api, type Member } from "./Api";

const api = new Api({ baseUrl: "https://directory.test" });
function Directory() {
  const [items, setItems] = useState<Member[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    api.members.searchMembers({ q: "Ada" }).then(
      (response) => {
        if (active) setItems(response.data.items);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);
  if (failed) return <p role="alert">Directory unavailable</p>;
  if (!items) return <p role="status">Loading members</p>;
  return (
    <ul>
      {items.map((member) => (
        <li key={member.id}>
          <Link to={"/members/" + member.id + "/edit"} state={member}>
            Edit {member.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function EditMember() {
  const { id } = useParams();
  const navigate = useNavigate();
  const member = useLocation().state as Member | undefined;
  const [conflict, setConflict] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { isSubmitting, errors },
  } = useForm<{ name: string }>({ defaultValues: { name: member?.name ?? "" } });
  const save = handleSubmit(async ({ name }) => {
    if (!id) return;
    try {
      const result = await api.members.updateMember(
        id,
        { name: name.trim() },
        { headers: { "If-Match": '"v1"' } },
      );
      reset();
      navigate("/saved/" + result.data.id, { state: result.data });
    } catch (error) {
      if (error instanceof Response && error.status === 412) setConflict(true);
      else setError("name", { message: "Save failed" }, { shouldFocus: true });
    }
  });
  return (
    <form onSubmit={save} noValidate>
      <label>
        Name
        <input
          {...register("name", { validate: (value) => value.trim().length > 0 || "Required" })}
        />
      </label>
      {errors.name && <p role="alert">{errors.name.message}</p>}
      {conflict && <p role="alert">Version conflict</p>}
      <button disabled={isSubmitting || conflict}>Save</button>
    </form>
  );
}
function Saved() {
  return <h1>Saved {useLocation().state?.name}</h1>;
}
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/members" element={<Directory />} />
      <Route path="/members/:id/edit" element={<EditMember />} />
      <Route path="/saved/:id" element={<Saved />} />
    </Routes>
  );
}

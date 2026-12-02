import React, { createContext, useContext } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Newspaper } from "lucide-react";
import { getMyNewsroomRole } from "@/lib/newsroom";

const DeskContext = createContext({ role: null, author_slug: null });
export const useNewsroomDesk = () => useContext(DeskContext);
export const canPublish = (role) => role === "editor" || role === "publisher";

// Opens the newsroom desk to platform admins and to newsroom staff (writer, editor, publisher).
export default function NewsroomDeskGate({ children }) {
  const { data, isLoading, isError } = useQuery({ queryKey: ["newsroom-my-role"], queryFn: getMyNewsroomRole, retry: false, staleTime: 60000 });
  if (isLoading) return <div className="flex min-h-[60vh] items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" /></div>;
  if (isError || !data?.role) {
    return <div className="mx-auto max-w-md px-4 py-24 text-center">
      <Newspaper className="mx-auto h-10 w-10 text-muted-foreground" />
      <h1 className="mt-4 text-2xl font-black">Newsroom desk</h1>
      <p className="mt-2 text-muted-foreground">Your account is not on the newsroom team. Ask a SKOR publisher to add you as a writer or editor.</p>
      <Link to="/newsroom" className="mt-6 inline-block font-bold text-primary">Read the Newsroom</Link>
    </div>;
  }
  return <DeskContext.Provider value={data}>{children}</DeskContext.Provider>;
}

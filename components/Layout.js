import { useSession, signIn, signOut } from "next-auth/react";
import Nav from "@/components/Nav";
import { useEffect, useState } from "react";
import Logo from "./Logo";

const devAuthEnabled = process.env.NODE_ENV === "development";

function hasDevAdminCookie() {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .includes("promaja_dev_admin=1");
}

export default function Layout({children}) {
  const [showNav, setShowNav] = useState(false);
  const [devAuthed, setDevAuthed] = useState(false);
  const { data: session } = useSession();

  useEffect(() => {
    setDevAuthed(devAuthEnabled && hasDevAdminCookie());
  }, []);

  async function devLogin() {
    await fetch("/api/dev-auth", { method: "POST" });
    window.location.reload();
  }

  if (!session && !devAuthed) {
    return (
      <div className="bg-gray-800 w-screen h-screen flex items-center">
      <div className="text-center w-full flex flex-col items-center gap-3">
          <button onClick={() => signIn('google')} className="bg-white p-2 px-4 rounded-lg">Login with Google</button>
          {devAuthEnabled && (
            <button onClick={devLogin} className="bg-orange-500 text-white p-2 px-4 rounded-lg">
              Local dev login
            </button>
          )}
      </div>
      </div>
    );
  }

  return (
    <div className="bg-white min-h-screen ">
      <div className="block md:hidden flex items-center p-4">
      <button onClick={() => setShowNav(true)}>
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-6">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
        </svg>
      </button>
      <div className="flex grow justify-center mr-6">
      <Logo />
      </div>
      </div>
      
      <div className="flex">
      <Nav show={showNav} />
      <div className="flex-grow min-w-0 p-4">
        {children}
      </div>
    </div>
    </div>
  );
}

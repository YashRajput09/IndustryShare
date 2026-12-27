import { Admin, AdminLink } from "./pages/Admin";
import { Settings } from "./pages/Settings";
import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  NavLink,
  Navigate,
  useLocation,
} from "react-router-dom";
import { ArrowUpRight, LogOut } from "lucide-react";
import "@fontsource-variable/manrope/index.css";
import "./style.css";
import { api, type User } from "./api";
import { Catalog, Details } from "./pages/Catalog";
import { Auth, Workspace } from "./pages/Account";
import "./theme.css";
function App() {
  const [user, set] = useState<User | null | undefined>();
  const [error, warn] = useState("");
  const location = useLocation();
  const returnId = new URLSearchParams(location.search).get("equipment");
  useEffect(() => {
    api<{ user: User }>("/auth/me")
      .then((d) => set(d.user))
      .catch(() => set(null));
  }, []);
  useEffect(() => {
  void window.scrollTo(0, 0);
}, [location.pathname]);
  async function logout() {
    try {
      await api("/auth/logout", {});
      set(null);
      warn("");
    } catch (e) {
      warn((e as Error).message);
    }
  }
  return (
    <>
      <a href="#app-content" className="skip-link">Skip to content</a>
      <header>
        <div className="wrap bar">
          <Link className="logo" to="/">
            <i />
            IndustryShare
          </Link>
          <nav>
            <NavLink to="/" end>
              Marketplace
            </NavLink>
            <NavLink to="/workspace">Workspace</NavLink>
            {user && <AdminLink />}
          </nav>
          <div className="tools">
            {user ? (
              <>
                <Link to="/settings" className="settings-link" title="Account settings">
                  {user.fullName.split(" ")[0]}
                </Link>
                <button className="plain" onClick={logout} aria-label="Log out">
                  <LogOut size={19} />
                </button>
              </>
            ) : (
              <>
                <Link to="/login">Log in</Link>
                <Link className="btn dark" to="/register">
                  Get started <ArrowUpRight size={18} />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      <div id="app-content" tabIndex={-1}>
      <Routes>
        <Route
          path="/settings"
          element={user === undefined ? <p>Loading account…</p> : user ? (
            <Settings saved={set} signedOut={() => set(null)} />
          ) : <Navigate to="/login" replace />}
        />
        <Route path="/admin" element={
          user === undefined ? <p>Loading account…</p> :
          user ? <Admin /> : <Navigate to="/login" replace />
        } />
        <Route path="/" element={<Catalog />} />
        <Route path="/equipment/:id" element={<Details signedIn={!!user} />} />
        {["login", "register"].map((page) => (
          <Route
            key={page}
            path={"/" + page}
            element={
              user ? (
                <Navigate
                  to={
                    returnId && /^[a-f0-9]{24}$/i.test(returnId)
                      ? "/equipment/" + returnId
                      : "/workspace"
                  }
                  replace
                />
              ) : (
                <Auth key={page} register={page === "register"} done={set} />
              )
            }
          />
        ))}
        <Route
          path="/workspace"
          element={
            user === undefined ? (
              <p>Loading account…</p>
            ) : user ? (
              <Workspace user={user} />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </div>
      <footer className="site-end">
        <div className="wrap">
          <Link to="/" className="logo"><i/>IndustryShare</Link>
          <Link to="/">Browse equipment</Link>
          <Link to={user?"/workspace":"/login"}>{user?"My organizations":"Account login"}</Link>
          <Link to={user?"/settings":"/register"}>{user?"Settings":"Register"}</Link>
        </div>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);

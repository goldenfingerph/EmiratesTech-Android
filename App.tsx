import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BarChart3, Bell, Check, ChevronDown, CircleDollarSign, ClipboardList, CreditCard, Download, Eye, FileText, History, LogOut, Menu, Package, Palette, Pencil, Plus, Printer, Search, Settings2, ShieldCheck, Smartphone, Store, Trash2, UserRound, Users, Wrench, X, Zap } from "lucide-react";
import { Route, Switch, Link, useLocation, Router as WouterRouter } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ErrorBoundary } from "@/components/error-boundary";
import { ThemePicker } from "@/components/theme-picker";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Database, Product, Repair, RepairStatus, Role, Sale, SaleItem, Staff, StoreSettings, formatDate, formatDateTime, getSessionUserId, hashSecret, isDesktop, loadDatabase, money, saveDatabase, saveSessionUserId } from "@/lib/repository";
import { applyColorTheme, loadColorThemePreference, saveColorThemePreference, type ColorThemePreference } from "@/lib/color-theme";
import { signInWeb, signOutWeb, type WebStaff } from "@/lib/web-auth";
import { supabase } from "@/lib/supabase";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient();
const navItems = [
  { href: "/", label: "Sales", icon: CreditCard },
  { href: "/repairs", label: "Repair desk", icon: Wrench },
  { href: "/analytics", label: "Analytics", icon: BarChart3, admin: true },
  { href: "/settings", label: "Settings", icon: Settings2, admin: true },
];
const statusOptions: RepairStatus[] = ["Received", "In Progress", "Pending Parts", "Done", "Claimed/Paid", "Cancelled"];

const cx = (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" ");
const todayIso = () => new Date().toISOString().slice(0, 10);
const lastWeekIso = () => { const date = new Date(); date.setDate(date.getDate() - 7); return date.toISOString().slice(0, 10); };

function Button({ children, className, variant = "primary", ...props }: { children: ReactNode; className?: string; variant?: "primary" | "quiet" | "outline" | "danger"; [key: string]: unknown }) {
  return <button type="button" className={cx("inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-bold transition-transform active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-45", variant === "primary" && "bg-primary text-primary-foreground shadow-[0_2px_0_hsl(var(--primary)/.72)] hover:brightness-105", variant === "quiet" && "text-muted-foreground hover:bg-muted hover:text-foreground", variant === "outline" && "border border-border bg-card text-foreground hover:bg-muted", variant === "danger" && "border border-destructive/25 bg-destructive/10 text-destructive hover:bg-destructive/15", className)} {...props}>{children}</button>;
}

function IconButton({ label, children, className, ...props }: { label: string; children: ReactNode; className?: string; [key: string]: unknown }) {
  return <button type="button" aria-label={label} title={label} className={cx("inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground", className)} {...props}>{children}</button>;
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="grid gap-1.5 text-xs font-bold uppercase tracking-[.08em] text-muted-foreground"><span>{label}</span>{children}{hint && <span className="font-normal normal-case tracking-normal">{hint}</span>}</label>;
}

function Input({ className, ...props }: { className?: string; [key: string]: unknown }) {
  return <input className={cx("h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary focus:ring-2 focus:ring-primary/20", className)} {...props} />;
}

function StatusPill({ status }: { status: RepairStatus }) {
  const color = status === "Done" ? "bg-[hsl(159_30%_89%)] text-[hsl(161_45%_28%)]" : status === "In Progress" ? "bg-[hsl(42_80%_88%)] text-[hsl(32_60%_29%)]" : status === "Pending Parts" ? "bg-[hsl(9_66%_92%)] text-[hsl(9_54%_40%)]" : status === "Claimed/Paid" ? "bg-muted text-muted-foreground" : status === "Cancelled" ? "bg-destructive/10 text-destructive" : "bg-[hsl(211_45%_91%)] text-[hsl(213_48%_34%)]";
  return <span data-testid={`status-repair-${status.toLowerCase().replaceAll(" ", "-")}`} className={cx("inline-flex w-fit items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold", color)}>{status}</span>;
}

function Login({ users, onLogin, onUserUpdated }: { users: Staff[]; onLogin: (user: Staff) => void; onUserUpdated: (user: Staff) => void }) {
  const [username, setUsername] = useState("ADMIN"); const [password, setPassword] = useState(""); const [error, setError] = useState(""); const [forgotMode, setForgotMode] = useState(false); const [resetUsername, setResetUsername] = useState("ADMIN"); const [resetAnswer, setResetAnswer] = useState(""); const [resetPassword, setResetPassword] = useState(""); const [resetError, setResetError] = useState("");
  const activeUsers = users.filter((user) => user.active);
  const selectedUser = activeUsers.find((user) => user.username.toLowerCase() === username.trim().toLowerCase());
  const resetUser = users.find((user) => user.role === "admin" && user.username.toLowerCase() === resetUsername.trim().toLowerCase());
  const signIn = async () => {
    const user = activeUsers.find((item) => item.username.toLowerCase() === username.trim().toLowerCase());
    if (!user || !password || (await hashSecret(password)) !== user.passwordHash) { setError("Incorrect username or password."); return; }
    setError(""); onLogin(user);
  };
  const recoverAdmin = async () => {
    if (!resetUser?.resetQuestion) { setResetError("No recovery question is configured for this Admin account. Ask an Admin to set one in Settings."); return; }
    if (!resetAnswer.trim() || resetPassword.length < 4) { setResetError("Enter the recovery answer and a new password with at least 4 characters."); return; }
    if ((await hashSecret(resetAnswer.trim().toLowerCase())) !== resetUser.resetAnswerHash) { setResetError("The recovery answer is not correct."); return; }
    const updated = { ...resetUser, passwordHash: await hashSecret(resetPassword) };
    onUserUpdated(updated); setPassword(""); setResetAnswer(""); setResetPassword(""); setResetError(""); setForgotMode(false); onLogin(updated);
  };
  return <main className="noise flex min-h-[100dvh] items-center justify-center bg-sidebar p-5 text-sidebar-foreground">
    <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-white/10 bg-sidebar/80 shadow-2xl md:grid-cols-[.82fr_1.18fr]">
      <section className="relative overflow-hidden bg-primary p-8 text-primary-foreground md:p-10">
        <div className="absolute -right-14 -top-14 h-44 w-44 rounded-full border-[24px] border-primary-foreground/10" />
        <div className="absolute -bottom-20 -left-16 h-56 w-56 rounded-full border-[32px] border-primary-foreground/10" />
        <div className="relative flex h-full flex-col justify-between gap-12">
          <div><div className="mb-10 flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-2xl bg-primary-foreground text-primary"><Zap size={22} fill="currentColor" /></div><span className="text-lg font-extrabold tracking-tight">Repair Shop Desk</span></div>
            <p className="mb-3 text-sm font-extrabold uppercase tracking-[.16em] opacity-70">Counter-side, sorted.</p>
            <h1 className="display max-w-xs text-4xl font-extrabold leading-[1.05] md:text-5xl">Keep the line moving.</h1>
            <p className="mt-5 max-w-xs text-sm leading-6 opacity-80">A focused workspace for repairs, stock, and the next customer at the counter.</p>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold opacity-75"><ShieldCheck size={15} /> Local-first workspace · works offline</div>
        </div>
      </section>
      <section className="p-7 md:p-10">
        {forgotMode ? <div><div className="mb-6"><p className="text-xs font-extrabold uppercase tracking-[.16em] text-primary">Account recovery</p><h2 className="display mt-2 text-3xl font-extrabold">Reset Admin password</h2><p className="mt-2 text-sm text-muted-foreground">Answer the recovery question configured in Settings.</p></div><div className="grid gap-4"><Field label="Admin username"><Input data-testid="input-reset-username" value={resetUsername} onChange={(e: any) => { setResetUsername(e.target.value.toUpperCase()); setResetError(""); }} /></Field>{resetUser?.resetQuestion ? <div className="rounded-xl border border-border bg-muted/50 p-3 text-sm font-bold">{resetUser.resetQuestion}</div> : <p className="rounded-xl border border-accent/30 bg-accent/10 p-3 text-xs leading-5 text-accent">No recovery question is configured for this account yet.</p>}<Field label="Recovery answer"><Input data-testid="input-reset-answer" value={resetAnswer} onChange={(e: any) => setResetAnswer(e.target.value)} /></Field><Field label="New password"><Input data-testid="input-reset-password" type="password" value={resetPassword} onChange={(e: any) => setResetPassword(e.target.value)} /></Field>{resetError && <p data-testid="text-reset-error" className="text-xs font-bold text-destructive">{resetError}</p>}<Button data-testid="button-reset-password" onClick={recoverAdmin}>Reset password</Button><Button variant="quiet" onClick={() => { setForgotMode(false); setResetError(""); }}>Back to sign in</Button></div></div> : <><div className="mb-8"><p className="text-xs font-extrabold uppercase tracking-[.16em] text-primary">Welcome back</p><h2 className="display mt-2 text-3xl font-extrabold">Sign in to the desk</h2><p className="mt-2 text-sm text-muted-foreground">Use your shop account to open the workspace.</p></div><div className="grid gap-4"><Field label="Username"><Input data-testid="input-login-username" value={username} onChange={(e: any) => { setUsername(e.target.value.toUpperCase()); setError(""); }} autoComplete="username" /></Field><Field label="Password"><Input data-testid="input-login-password" type="password" value={password} onChange={(e: any) => { setPassword(e.target.value); setError(""); }} onKeyDown={(e: any) => { if (e.key === "Enter") void signIn(); }} autoComplete="current-password" /></Field>{error && <p data-testid="text-login-error" className="text-xs font-bold text-destructive">{error}</p>}<Button data-testid="button-enter-workspace" className="w-full py-3" onClick={() => void signIn()}>Enter workspace <ChevronDown size={16} className="-rotate-90" /></Button><button type="button" data-testid="button-forgot-password" onClick={() => { setForgotMode(true); setResetUsername("ADMIN"); setResetError(""); }} className="text-xs font-bold text-primary hover:underline">Forgot Admin password?</button></div></>}
        <p data-testid="text-powered-by" className="mt-6 text-center text-[10px] font-extrabold uppercase tracking-[.12em] text-muted-foreground/75">Powered by Emirates Technology PPC<span data-testid="text-powered-by-email" className="mt-1 block normal-case tracking-normal text-[11px] font-semibold">johnkill@outlook.com</span></p>
      </section>
    </div>
  </main>;
}

function WebLogin({ onLogin }: { onLogin: (user: WebStaff) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const user = await signInWeb(email, password);
      onLogin(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-sidebar p-5 text-sidebar-foreground">
      <section className="w-full max-w-md rounded-3xl border border-border bg-card p-8 text-foreground shadow-xl">
        <h1 className="text-2xl font-extrabold">Repair Shop Desk</h1>
        <p className="mb-6 mt-2 text-sm text-muted-foreground">
          Sign in with your shop account.
        </p>
        <div className="grid gap-4">
          <Field label="Email">
            <Input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e: any) => setEmail(e.target.value)}
            />
          </Field>
          <Field label="Password">
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e: any) => setPassword(e.target.value)}
              onKeyDown={(e: any) => {
                if (e.key === "Enter") void submit();
              }}
            />
          </Field>
          {error && <p className="text-sm font-bold text-destructive">{error}</p>}
          <Button className="w-full" onClick={() => void submit()} disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
        </div>
      </section>
    </main>
  );
}

function Shell({ role, onLogout, children, db, currentUser, colorTheme, onColorThemeChange }: { role: Role; onLogout: () => void; children: ReactNode; db: Database; currentUser: Staff; colorTheme: ColorThemePreference; onColorThemeChange: (preference: ColorThemePreference) => void }) {
  const [location] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const userInitials = currentUser.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  return <div className="noise min-h-[100dvh] bg-background text-foreground">
    <aside className={cx("fixed inset-y-0 left-0 z-40 flex w-[244px] flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-transform md:translate-x-0", mobileOpen ? "translate-x-0" : "-translate-x-full")}>
      <div className="flex h-[76px] items-center gap-3 border-b border-sidebar-border px-5"><div className="grid h-9 w-9 place-items-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground"><Zap size={19} fill="currentColor" /></div><div><p className="text-[15px] font-extrabold tracking-tight">Repair Shop Desk</p><p className="mono text-[10px] text-sidebar-foreground/55">{db.settings.name.toUpperCase()}</p></div><IconButton label="Close navigation" className="ml-auto text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-foreground md:hidden" onClick={() => setMobileOpen(false)}><X size={18} /></IconButton></div>
      <div className="px-3 pt-6"><p className="px-3 pb-2 text-[10px] font-extrabold uppercase tracking-[.16em] text-sidebar-foreground/45">Workspace</p>{navItems.map(({ href, label, icon: Icon, admin }) => admin && role !== "admin" ? null : <Link key={href} href={href} data-testid={`link-nav-${label.toLowerCase().replace(" ", "-")}`} onClick={() => setMobileOpen(false)} className={cx("group mb-1 flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold transition-colors", location === href ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-sm" : "text-sidebar-foreground/72 hover:bg-sidebar-accent hover:text-sidebar-foreground")}><Icon size={18} strokeWidth={location === href ? 2.5 : 2} /><span>{label}</span>{href === "/" && <span className={cx("mono ml-auto text-[10px]", location === href ? "opacity-70" : "text-sidebar-foreground/35")}>⌘1</span>}</Link>)}</div>
      <div className="mt-auto border-t border-sidebar-border p-3"><div className="mb-2 flex items-center gap-3 rounded-xl bg-sidebar-accent/60 p-3"><div className="grid h-9 w-9 place-items-center rounded-full bg-accent text-accent-foreground text-xs font-extrabold">{userInitials}</div><div className="min-w-0 flex-1"><p data-testid="text-current-user-name" className="truncate text-xs font-extrabold">{currentUser.name}</p><p className="text-[10px] capitalize text-sidebar-foreground/50">{role}</p></div><span className="h-2 w-2 rounded-full bg-[hsl(158_60%_53%)]" /></div><button data-testid="button-logout" onClick={onLogout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-bold text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground"><LogOut size={16} /> Sign out</button></div>
    </aside>
    {mobileOpen && <button data-testid="button-close-overlay" aria-label="Close menu" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-30 bg-foreground/25 md:hidden" />}
    <div className="md:pl-[244px]"><header className="sticky top-0 z-20 flex h-[76px] items-center justify-between border-b border-border bg-background/90 px-5 backdrop-blur md:px-8"><div className="flex items-center gap-3"><IconButton label="Open navigation" className="md:hidden" onClick={() => setMobileOpen(true)}><Menu size={20} /></IconButton><div className="md:hidden"><p className="font-extrabold">Repair Shop Desk</p></div><div className="hidden items-center gap-2 text-xs text-muted-foreground md:flex"><span className="h-2 w-2 rounded-full bg-[hsl(158_60%_47%)]" /> Offline ready <span className="mx-1 text-border">/</span> {new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric" }).format(new Date())}</div></div><div className="flex items-center gap-2"><span className="hidden rounded-lg bg-muted px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground sm:inline">⌘ K&nbsp; Search</span><IconButton label="Change color theme" data-testid="button-open-color-themes" onClick={() => setThemePickerOpen(true)}><Palette size={18} /></IconButton><IconButton label="Notifications" data-testid="button-notifications"><Bell size={18} /></IconButton><div className="hidden h-6 w-px bg-border sm:block" /><span data-testid="text-header-user-name" className="hidden text-xs font-bold text-muted-foreground sm:inline">{currentUser.name}</span></div></header><main className="mx-auto max-w-[1500px] p-5 md:p-8">{children}</main></div>
    <ThemePicker open={themePickerOpen} preference={colorTheme} onChange={onColorThemeChange} onClose={() => setThemePickerOpen(false)} />
  </div>;
}

function PageHeading({ eyebrow, title, detail, action }: { eyebrow: string; title: string; detail: string; action?: ReactNode }) {
  return <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="mono text-[10px] font-bold uppercase tracking-[.18em] text-primary">{eyebrow}</p><h1 className="display mt-1 text-3xl font-extrabold tracking-tight md:text-4xl">{title}</h1><p className="mt-2 text-sm text-muted-foreground">{detail}</p></div>{action}</div>;
}

function Stat({ label, value, caption, icon: Icon, accent = "primary" }: { label: string; value: string; caption: string; icon: typeof Package; accent?: "primary" | "accent" | "teal" }) {
  return <div data-testid={`stat-${label.toLowerCase().replaceAll(" ", "-")}`} className="rounded-2xl border border-border bg-card p-5 shadow-[0_1px_2px_hsl(30_20%_20%/0.03)]"><div className="flex items-start justify-between"><p className="text-[11px] font-extrabold uppercase tracking-[.1em] text-muted-foreground">{label}</p><div className={cx("grid h-8 w-8 place-items-center rounded-lg", accent === "accent" ? "bg-accent/15 text-accent" : accent === "teal" ? "bg-[hsl(174_34%_88%)] text-[hsl(174_34%_34%)]" : "bg-primary/15 text-primary")}><Icon size={16} /></div></div><p className="display mt-4 text-2xl font-extrabold">{value}</p><p className="mt-1 text-xs text-muted-foreground">{caption}</p></div>;
}

function PosPage({ db, updateDb, notify, role }: { db: Database; updateDb: (fn: (db: Database) => Database) => void; notify: (message: string) => void; role: Role }) {
  const [query, setQuery] = useState(""); const [category, setCategory] = useState("All"); const [cart, setCart] = useState<SaleItem[]>([]); const [cash, setCash] = useState("150"); const [receipt, setReceipt] = useState<Sale | null>(null); const [printReceipt, setPrintReceipt] = useState(true); const [productEditor, setProductEditor] = useState<Product | null>(null); const [stockEditor, setStockEditor] = useState(false);
  const productCategories = Array.from(new Set(["Accessories", "Parts", ...db.products.map((product) => product.category)]));
  const categories = ["All", ...productCategories];
  const filtered = db.products.filter((product) => (category === "All" || product.category === category) && `${product.name} ${product.sku} ${product.category}`.toLowerCase().includes(query.toLowerCase()));
  const subtotal = cart.reduce((sum, item) => sum + (item.unitPrice - item.discount) * item.quantity, 0);
  const tax = subtotal * (db.settings.taxRate / 100); const total = subtotal + tax; const change = Math.max(0, Number(cash || 0) - total);
  const addProduct = (product: Product) => { setCart((current) => { const found = current.find((item) => item.productId === product.id); if (found && found.quantity >= product.stock) return current; if (found) return current.map((item) => item.productId === product.id ? { ...item, quantity: item.quantity + 1 } : item); return [...current, { productId: product.id, name: product.name, quantity: 1, unitPrice: product.price, discount: 0 }]; }); };
  const completeSale = () => { if (!cart.length || Number(cash) < total) return; const sale: Sale = { id: `s-${Date.now()}`, type: "sale", total, profit: cart.reduce((sum, item) => { const product = db.products.find((p) => p.id === item.productId); return sum + ((item.unitPrice - item.discount) - (product?.costPrice || 0)) * item.quantity; }, 0), createdAt: new Date().toISOString(), items: cart }; updateDb((current) => ({ ...current, products: current.products.map((product) => { const item = cart.find((line) => line.productId === product.id); return item ? { ...product, stock: product.stock - item.quantity } : product; }), sales: [sale, ...current.sales] })); setReceipt(printReceipt ? sale : null); setCart([]); setCash("150"); setPrintReceipt(true); notify(`Sale complete — stock updated ${isDesktop() ? "in the desktop database." : "locally."}${printReceipt ? "" : " No receipt requested."}`); };
  const openProductEditor = () => { if (role === "admin") setProductEditor({ id: "", name: "", sku: "", category: "Accessories", price: 0, costPrice: 0, stock: 0, lowStockThreshold: 3 }); };
  const saveProduct = (product: Product) => { if (role !== "admin") return; const name = product.name.trim(); const sku = product.sku.trim(); const productCategory = product.category.trim(); if (!name || !sku || !productCategory || product.price < 0 || product.costPrice < 0 || product.stock < 0 || product.lowStockThreshold < 0 || !Number.isInteger(product.stock) || !Number.isInteger(product.lowStockThreshold)) { notify("Complete the item details with valid values."); return; } if (db.products.some((item) => item.sku.trim().toLowerCase() === sku.toLowerCase())) { notify("That barcode or item code is already in use."); return; } updateDb((current) => ({ ...current, products: [...current.products, { ...product, id: `p-${Date.now()}`, name, sku, category: productCategory }] })); setProductEditor(null); notify(`${name} added to inventory.`); };
  const receiveStock = (productId: string, quantity: number) => { if (role !== "admin" || !productId || !Number.isInteger(quantity) || quantity < 1) return; updateDb((current) => ({ ...current, products: current.products.map((product) => product.id === productId ? { ...product, stock: product.stock + quantity } : product) })); setStockEditor(false); notify("New stock received and inventory updated."); };
  const deleteProduct = (product: Product) => { if (role !== "admin") return; if (!window.confirm(`Delete ${product.name} from inventory?`)) return; updateDb((current) => ({ ...current, products: current.products.filter((item) => item.id !== product.id) })); setCart((current) => current.filter((item) => item.productId !== product.id)); notify(`${product.name} was deleted from inventory.`); };
  return <div className="animate-rise"><PageHeading eyebrow="Front counter / 01" title="Sales" detail="Choose an item to sell, build a ticket, and collect payment." action={<div className="flex flex-wrap items-center justify-end gap-2"><div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-muted-foreground"><span className="h-2 w-2 rounded-full bg-[hsl(158_60%_47%)]" /> Register open</div>{role === "admin" && <><Button data-testid="button-receive-stock" variant="outline" onClick={() => setStockEditor(true)}><Package size={16} /> Receive stock</Button><Button data-testid="button-add-item" variant="outline" onClick={openProductEditor}><Plus size={16} /> Add item</Button></>}</div>} />
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_390px]">
      <section className="min-w-0"><div className="mb-4 flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={17} /><Input data-testid="input-product-search" type="search" value={query} onChange={(e: any) => setQuery(e.target.value)} placeholder="Search products or scan SKU..." className="h-11 pl-10" /></div><div className="flex gap-1 rounded-xl border border-border bg-card p-1">{categories.map((item) => <button key={item} data-testid={`button-category-${item.toLowerCase()}`} onClick={() => setCategory(item)} className={cx("rounded-lg px-3 py-2 text-xs font-extrabold transition-colors", category === item ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted")}>{item}</button>)}</div></div>
        <div className="mb-3 flex items-center justify-between"><p className="text-xs font-bold text-muted-foreground">{filtered.length} items on shelf</p><span className="mono text-[10px] text-muted-foreground/70">SORT: POPULAR</span></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{filtered.map((product) => { const low = product.stock <= product.lowStockThreshold; return <div key={product.id} data-testid={`card-product-${product.id}`} className="group relative min-h-[164px] overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_hsl(30_20%_20%/0.03)] transition-all hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-md"><button type="button" onClick={() => addProduct(product)} disabled={product.stock === 0} className="relative h-full min-h-[164px] w-full p-4 text-left disabled:cursor-not-allowed disabled:opacity-55"><div className="mb-7 flex items-start justify-between"><div className={cx("grid h-10 w-10 place-items-center rounded-xl", product.category === "Parts" ? "bg-accent/12 text-accent" : "bg-primary/12 text-primary")}><Package size={19} /></div><span className={cx("rounded-md px-2 py-1 text-[10px] font-extrabold", low ? "bg-accent/12 text-accent" : "bg-muted text-muted-foreground")}>{product.stock === 0 ? "Out of stock" : low ? `${product.stock} left` : `${product.stock} in stock`}</span></div><p className="text-sm font-extrabold leading-5">{product.name}</p><div className="mt-1 flex items-center justify-between"><span className="mono text-[10px] text-muted-foreground">{product.sku}</span><span className="font-extrabold">{money(product.price)}</span></div><span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2 py-1 text-[10px] font-extrabold text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground"><Plus size={13} /> Sell item</span></button>{role === "admin" && <IconButton label={`Delete ${product.name}`} data-testid={`button-delete-product-${product.id}`} className="absolute right-2 top-2 z-10 h-8 w-8 text-destructive hover:bg-destructive/10" onClick={() => deleteProduct(product)}><Trash2 size={14} /></IconButton>}</div>; })}</div>
        {!filtered.length && <div data-testid="empty-products" className="rounded-2xl border border-dashed border-border bg-card px-6 py-16 text-center"><Search className="mx-auto text-muted-foreground/50" /><p className="mt-3 font-bold">No matching stock</p><p className="mt-1 text-sm text-muted-foreground">Try a product name or SKU.</p></div>}
      </section>
      <section className="h-fit overflow-hidden rounded-2xl border border-border bg-card shadow-[0_4px_16px_hsl(30_20%_20%/0.05)] xl:sticky xl:top-[100px]"><div className="flex items-center justify-between border-b border-border px-5 py-4"><div><p className="text-sm font-extrabold">Current ticket</p><p className="mono mt-0.5 text-[10px] text-muted-foreground">SALE · {new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p></div><span data-testid="text-cart-count" className="rounded-full bg-primary/15 px-2.5 py-1 text-xs font-extrabold text-primary">{cart.reduce((sum, item) => sum + item.quantity, 0)} items</span></div>
        <div className="max-h-[330px] min-h-[150px] overflow-y-auto p-3 scrollbar-thin">{cart.length ? cart.map((item) => <div key={item.productId} data-testid={`row-cart-${item.productId}`} className="mb-1 rounded-xl p-2 hover:bg-muted/60"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-xs font-extrabold">{item.name}</p><p className="mono mt-1 text-[10px] text-muted-foreground">{money(item.unitPrice)} each</p></div><span className="text-xs font-extrabold">{money((item.unitPrice - item.discount) * item.quantity)}</span></div><div className="mt-2 flex items-center justify-between"><div className="flex items-center rounded-lg border border-border bg-background"><IconButton label={`Decrease ${item.name}`} data-testid={`button-decrease-${item.productId}`} className="h-7 w-7" onClick={() => setCart(cart.map((line) => line.productId === item.productId ? { ...line, quantity: Math.max(1, line.quantity - 1) } : line))}><span className="text-lg leading-none">−</span></IconButton><span data-testid={`text-quantity-${item.productId}`} className="w-7 text-center text-xs font-extrabold">{item.quantity}</span><IconButton label={`Increase ${item.name}`} data-testid={`button-increase-${item.productId}`} className="h-7 w-7" onClick={() => { const product = db.products.find((p) => p.id === item.productId); if (product && item.quantity < product.stock) setCart(cart.map((line) => line.productId === item.productId ? { ...line, quantity: line.quantity + 1 } : line)); }}><span className="text-lg leading-none">+</span></IconButton></div><div className="flex items-center gap-2"><label className="flex items-center gap-1 text-[10px] font-bold text-muted-foreground">DISC <input data-testid={`input-discount-${item.productId}`} aria-label={`Discount for ${item.name}`} type="number" min="0" max={item.unitPrice} value={item.discount} onChange={(e: any) => setCart(cart.map((line) => line.productId === item.productId ? { ...line, discount: Math.min(item.unitPrice, Math.max(0, Number(e.target.value))) } : line))} className="h-7 w-14 rounded-md border border-input bg-background px-1 text-right text-xs" /></label><IconButton label={`Remove ${item.name}`} data-testid={`button-remove-${item.productId}`} className="h-7 w-7 text-destructive hover:bg-destructive/10" onClick={() => setCart(cart.filter((line) => line.productId !== item.productId))}><Trash2 size={13} /></IconButton></div></div></div>) : <div data-testid="empty-cart" className="grid min-h-[145px] place-items-center text-center"><div><ShoppingBagIcon /><p className="mt-2 text-sm font-bold">Ticket is empty</p><p className="mt-1 text-xs text-muted-foreground">Tap a product to add it here.</p></div></div>}</div>
        <div className="border-t border-border bg-muted/35 p-5"><div className="space-y-2 text-xs"><div className="flex justify-between text-muted-foreground"><span>Subtotal</span><span data-testid="text-subtotal" className="font-bold text-foreground">{money(subtotal)}</span></div><div className="flex justify-between text-muted-foreground"><span>Tax · {db.settings.taxRate}%</span><span data-testid="text-tax" className="font-bold text-foreground">{money(tax)}</span></div><div className="my-3 flex justify-between border-t border-border pt-3 text-base font-extrabold"><span>Total</span><span data-testid="text-total">{money(total)}</span></div></div><Field label="Cash received"><div className="relative"><span className="absolute left-3 top-2.5 font-bold text-muted-foreground">₱</span><Input data-testid="input-cash-received" type="number" min="0" value={cash} onChange={(e: any) => setCash(e.target.value)} className="pl-7" /></div></Field><div className="mt-3 flex items-center justify-between rounded-lg bg-[hsl(159_30%_89%)] px-3 py-2 text-xs font-extrabold text-[hsl(161_45%_28%)]"><span>Change</span><span data-testid="text-change" className="mono">{money(change)}</span></div><label className="mt-3 flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-card px-3 py-3"><input data-testid="checkbox-print-receipt" type="checkbox" checked={printReceipt} onChange={(e: any) => setPrintReceipt(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[hsl(42_88%_55%)]" /><span><span className="block text-xs font-extrabold">Print receipt</span><span className="mt-0.5 block text-[11px] text-muted-foreground">Uncheck if the customer does not need one.</span></span></label><Button data-testid="button-complete-sale" disabled={!cart.length || Number(cash) < total} onClick={completeSale} className="mt-3 w-full py-3">Complete sale <Check size={16} /></Button></div>
      </section>
    </div>
    {receipt && <ReceiptModal sale={receipt} settings={db.settings} onClose={() => setReceipt(null)} />}
    {productEditor && <ProductEditor product={productEditor} categories={productCategories} onChange={setProductEditor} onClose={() => setProductEditor(null)} onSave={saveProduct} />}
    {stockEditor && <StockReceivingModal products={db.products} onClose={() => setStockEditor(false)} onReceive={receiveStock} />}
  </div>;
}

function ShoppingBagIcon() { return <div className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-muted text-muted-foreground"><Package size={18} /></div>; }

function ReceiptModal({ sale, settings, onClose }: { sale: Sale; settings: StoreSettings; onClose: () => void }) {
  return <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-5"><div data-testid="modal-receipt" className="w-full max-w-sm rounded-2xl bg-card p-6 shadow-2xl"><div className="flex items-start justify-between"><div><div className="mb-2 grid h-9 w-9 place-items-center rounded-xl bg-primary text-primary-foreground"><Zap size={17} fill="currentColor" /></div><h2 className="display text-2xl font-extrabold">{settings.name}</h2><p className="mt-1 text-xs text-muted-foreground">{settings.address} · {settings.phone}</p></div><IconButton label="Close receipt" data-testid="button-close-receipt" onClick={onClose}><X size={18} /></IconButton></div><div className="my-5 border-y border-dashed border-border py-4"><div className="mb-3 flex justify-between text-[10px] uppercase tracking-wider text-muted-foreground"><span>Receipt {sale.id}</span><span>{formatDateTime(sale.createdAt)}</span></div>{sale.items.map((item) => <div key={item.productId} className="mb-2 flex justify-between text-sm"><span>{item.quantity} × {item.name}{item.discount ? " (discount)" : ""}</span><span className="font-bold">{money((item.unitPrice - item.discount) * item.quantity)}</span></div>)}<div className="mt-4 flex justify-between border-t border-border pt-3 font-extrabold"><span>Total paid</span><span data-testid="text-receipt-total">{money(sale.total)}</span></div></div><p className="text-center text-xs text-muted-foreground">{settings.receiptFooter}</p><Button data-testid="button-print-receipt" variant="outline" onClick={() => window.print()} className="mt-5 w-full"><Printer size={15} /> Print receipt</Button></div></div>;
}

function LegacyProductEditor({ product, onChange, onClose, onSave }: { product: Product; onChange: (product: Product) => void; onClose: () => void; onSave: (product: Product) => void }) {
  const set = (field: keyof Product, value: string | number) => onChange({ ...product, [field]: value });
  const valid = product.name.trim() && product.sku.trim() && product.category.trim() && product.price >= 0 && product.costPrice >= 0 && product.stock >= 0 && product.lowStockThreshold >= 0 && Number.isInteger(product.stock) && Number.isInteger(product.lowStockThreshold);
  return <Modal title="Add inventory item" onClose={onClose}><div className="grid gap-4 sm:grid-cols-2"><div className="sm:col-span-2"><Field label="Item name"><Input data-testid="input-item-name" value={product.name} onChange={(e: any) => set("name", e.target.value)} placeholder="e.g. MagSafe Charging Cable" autoFocus /></Field></div><Field label="Barcode / item code" hint="Scan or type the code used at checkout."><Input data-testid="input-item-code" value={product.sku} onChange={(e: any) => set("sku", e.target.value)} placeholder="e.g. ACC-MAG-01" /></Field><Field label="Category"><Input data-testid="input-item-category" value={product.category} onChange={(e: any) => set("category", e.target.value)} placeholder="Accessories or Parts" /></Field><Field label="Selling price"><Input data-testid="input-item-price" type="number" min="0" step="0.01" value={product.price} onChange={(e: any) => set("price", Math.max(0, Number(e.target.value)))} /></Field><Field label="Cost price" hint="Visible to admins only."><Input data-testid="input-item-cost" type="number" min="0" step="0.01" value={product.costPrice} onChange={(e: any) => set("costPrice", Math.max(0, Number(e.target.value)))} /></Field><Field label="Opening stock"><Input data-testid="input-item-stock" type="number" min="0" step="1" value={product.stock} onChange={(e: any) => set("stock", Math.max(0, Number(e.target.value)))} /></Field><Field label="Low-stock alert at"><Input data-testid="input-item-low-stock" type="number" min="0" step="1" value={product.lowStockThreshold} onChange={(e: any) => set("lowStockThreshold", Math.max(0, Number(e.target.value)))} /></Field></div><div className="mt-7 flex justify-end gap-2 border-t border-border pt-4"><Button data-testid="button-cancel-item" variant="quiet" onClick={onClose}>Cancel</Button><Button data-testid="button-save-item" disabled={!valid} onClick={() => onSave(product)}>Add item <Check size={16} /></Button></div></Modal>;
}

function ProductEditor({ product, categories, onChange, onClose, onSave }: { product: Product; categories: string[]; onChange: (product: Product) => void; onClose: () => void; onSave: (product: Product) => void }) {
  const addCategoryValue = "__add_new_category__"; const [categoryMode, setCategoryMode] = useState(categories.includes(product.category) ? product.category : addCategoryValue); const [newCategory, setNewCategory] = useState(categories.includes(product.category) ? "" : product.category);
  const set = (field: keyof Product, value: string | number) => onChange({ ...product, [field]: value });
  const selectCategory = (value: string) => { setCategoryMode(value); if (value !== addCategoryValue) set("category", value); else set("category", newCategory); };
  const valid = product.name.trim() && product.sku.trim() && product.category.trim() && product.price >= 0 && product.costPrice >= 0 && product.stock >= 0 && product.lowStockThreshold >= 0 && Number.isInteger(product.stock) && Number.isInteger(product.lowStockThreshold);
  return <Modal title="Add inventory item" onClose={onClose}><div className="grid gap-4 sm:grid-cols-2"><div className="sm:col-span-2"><Field label="Item name"><Input data-testid="input-item-name" value={product.name} onChange={(e: any) => set("name", e.target.value)} placeholder="e.g. MagSafe Charging Cable" autoFocus /></Field></div><Field label="Barcode / item code" hint="Scan or type the code used at checkout."><Input data-testid="input-item-code" value={product.sku} onChange={(e: any) => set("sku", e.target.value)} placeholder="e.g. ACC-MAG-01" /></Field><Field label="Category"><select data-testid="select-item-category" value={categoryMode} onChange={(e) => selectCategory(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm">{categories.map((category) => <option key={category} value={category}>{category}</option>)}<option value={addCategoryValue}>+ Add category</option></select>{categoryMode === addCategoryValue && <Input data-testid="input-new-category" value={newCategory} onChange={(e: any) => { setNewCategory(e.target.value); set("category", e.target.value); }} placeholder="Enter new category" className="mt-2" autoFocus />}</Field><Field label="Selling price"><Input data-testid="input-item-price" type="number" min="0" step="0.01" value={product.price} onChange={(e: any) => set("price", Math.max(0, Number(e.target.value)))} /></Field><Field label="Cost price" hint="Visible to admins only."><Input data-testid="input-item-cost" type="number" min="0" step="0.01" value={product.costPrice} onChange={(e: any) => set("costPrice", Math.max(0, Number(e.target.value)))} /></Field><Field label="Opening stock"><Input data-testid="input-item-stock" type="number" min="0" step="1" value={product.stock} onChange={(e: any) => set("stock", Math.max(0, Number(e.target.value)))} /></Field><Field label="Low-stock alert at"><Input data-testid="input-item-low-stock" type="number" min="0" step="1" value={product.lowStockThreshold} onChange={(e: any) => set("lowStockThreshold", Math.max(0, Number(e.target.value)))} /></Field></div><div className="mt-7 flex justify-end gap-2 border-t border-border pt-4"><Button data-testid="button-cancel-item" variant="quiet" onClick={onClose}>Cancel</Button><Button data-testid="button-save-item" disabled={!valid} onClick={() => onSave(product)}>Add item <Check size={16} /></Button></div></Modal>;
}

function StockReceivingModal({ products, onClose, onReceive }: { products: Product[]; onClose: () => void; onReceive: (productId: string, quantity: number) => void }) {
  const [productId, setProductId] = useState(products[0]?.id || ""); const [quantity, setQuantity] = useState(1);
  return <Modal title="Receive new stock" onClose={onClose}><div className="grid gap-4"><Field label="Item"><select data-testid="select-receive-stock-item" value={productId} onChange={(e) => setProductId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm">{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.stock} currently in stock</option>)}</select></Field><Field label="Quantity received"><Input data-testid="input-receive-stock-quantity" type="number" min="1" step="1" value={quantity} onChange={(e: any) => setQuantity(Math.max(1, Number(e.target.value)))} /></Field></div><div className="mt-7 flex justify-end gap-2 border-t border-border pt-4"><Button variant="quiet" onClick={onClose}>Cancel</Button><Button data-testid="button-save-received-stock" disabled={!productId || !Number.isInteger(quantity) || quantity < 1} onClick={() => onReceive(productId, quantity)}>Add stock <Check size={16} /></Button></div></Modal>;
}

function RepairPage({ db, updateDb, notify, role }: { db: Database; updateDb: (fn: (db: Database) => Database) => void; notify: (message: string) => void; role: Role }) {
  const [query, setQuery] = useState(""); const [filter, setFilter] = useState<RepairStatus | "All">("All"); const [editor, setEditor] = useState<Repair | null>(null); const [ticket, setTicket] = useState<Repair | null>(null); const [payment, setPayment] = useState<Repair | null>(null);
  const normalizedQuery = query.trim().toLowerCase(); const phoneQuery = normalizedQuery.replace(/\D/g, "");
  const visible = db.repairs.filter((repair) => { const textMatch = `${repair.ticketId} ${repair.customerName} ${repair.phone} ${repair.device}`.toLowerCase().includes(normalizedQuery); const phoneMatch = phoneQuery.length > 0 && repair.phone.replace(/\D/g, "").includes(phoneQuery); return (filter === "All" || repair.status === filter) && (textMatch || phoneMatch); }).sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt));
  const openNew = () => setEditor({ id: "", ticketId: `R-${1049 + db.repairs.length}`, customerName: "", phone: "", device: "", issue: "", estimatedCost: 0, downPayment: 0, status: "Received", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  const saveRepair = (repair: Repair) => { if (!repair.customerName || !repair.device || !repair.issue) return; const now = new Date().toISOString(); updateDb((current) => ({ ...current, repairs: repair.id ? current.repairs.map((item) => item.id === repair.id ? { ...repair, updatedAt: now } : item) : [{ ...repair, id: `r-${Date.now()}`, createdAt: now, updatedAt: now }, ...current.repairs] })); setEditor(null); notify(repair.id ? "Repair ticket updated." : "Repair ticket created."); };
  const updateStatus = (repair: Repair, status: RepairStatus) => { updateDb((current) => ({ ...current, repairs: current.repairs.map((item) => item.id === repair.id ? { ...item, status, updatedAt: new Date().toISOString() } : item) })); notify(`${repair.ticketId} moved to ${status}.`); };
  const removeRepair = (repair: Repair) => { if (role !== "admin" || !window.confirm(`Delete ${repair.ticketId}?`)) return; updateDb((current) => ({ ...current, repairs: current.repairs.filter((item) => item.id !== repair.id) })); notify("Ticket removed."); };
  const recordPayment = (amount: number) => {
    if (!payment) return;
    const nextDownPayment = Math.min(payment.estimatedCost, payment.downPayment + amount);
    const nextStatus = nextDownPayment >= payment.estimatedCost ? "Claimed/Paid" : payment.status;
    const now = new Date().toISOString();
    const sale: Sale = {
      id: `s-${Date.now()}`,
      type: "repair",
      total: amount,
      profit: amount,
      createdAt: now,
      items: [],
      repairId: payment.id,
      repairDetails: {
        ticketId: payment.ticketId,
        customerName: payment.customerName,
        phone: payment.phone,
        device: payment.device,
        issue: payment.issue,
        estimatedCost: payment.estimatedCost,
        downPayment: nextDownPayment,
        status: nextStatus,
      },
    };
    updateDb((current) => ({
      ...current,
      repairs: current.repairs.map((item) => item.id === payment.id
        ? { ...item, downPayment: nextDownPayment, updatedAt: now, status: nextStatus }
        : item),
      sales: [sale, ...current.sales],
    }));
    setPayment(null);
    notify(`Payment of ${money(amount)} recorded in sales.`);
  };
  return <div className="animate-rise"><PageHeading eyebrow="Service counter / 02" title="Repair desk" detail="Intake, track, and hand back every device with confidence." action={<Button data-testid="button-new-repair" onClick={openNew}><Plus size={17} /> New repair</Button>} />
    <div className="mb-5 grid gap-3 sm:grid-cols-3"><Stat label="Open tickets" value={String(db.repairs.filter((r) => !["Claimed/Paid", "Done", "Cancelled"].includes(r.status)).length)} caption="Needs attention today" icon={ClipboardList} /><Stat label="Ready to collect" value={String(db.repairs.filter((r) => r.status === "Done").length)} caption="Send the pickup nudge" icon={Bell} accent="teal" /><Stat label="On the bench" value={money(db.repairs.filter((r) => !["Claimed/Paid", "Cancelled"].includes(r.status)).reduce((sum, r) => sum + Math.max(0, r.estimatedCost - r.downPayment), 0))} caption="Outstanding estimates" icon={CircleDollarSign} accent="accent" /></div>
    <section className="overflow-hidden rounded-2xl border border-border bg-card"><div className="flex flex-col gap-3 border-b border-border p-4 md:flex-row md:items-center"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} /><Input data-testid="input-repair-search" value={query} onChange={(e: any) => setQuery(e.target.value)} placeholder="Search ticket, customer, phone, or device..." className="pl-9" /></div><div className="flex gap-1 overflow-auto pb-1 md:pb-0">{(["All", ...statusOptions] as const).map((item) => <button key={item} data-testid={`button-repair-filter-${item.toString().toLowerCase().replaceAll(" ", "-")}`} onClick={() => setFilter(item)} className={cx("whitespace-nowrap rounded-lg px-2.5 py-2 text-[11px] font-extrabold", filter === item ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted")}>{item}</button>)}</div></div><div className="divide-y divide-border">{visible.map((repair) => <div key={repair.id} data-testid={`row-repair-${repair.id}`} className="grid gap-4 p-4 transition-colors hover:bg-muted/30 md:grid-cols-[1.35fr_1.1fr_1fr_auto] md:items-center"><div className="flex items-start gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground"><Smartphone size={18} /></div><div className="min-w-0"><div className="flex items-center gap-2"><span className="mono text-[11px] font-bold text-primary">{repair.ticketId}</span><StatusPill status={repair.status} /></div><p data-testid={`text-customer-${repair.id}`} className="mt-1 truncate text-sm font-extrabold">{repair.customerName}</p><p className="truncate text-xs text-muted-foreground">{repair.device} · {repair.issue}</p></div></div><div><p className="text-xs font-bold">{repair.phone}</p><p className="mt-1 text-[11px] text-muted-foreground">Opened {formatDate(repair.createdAt)}</p></div><div><p className="text-xs text-muted-foreground">Estimate <span className="font-extrabold text-foreground">{money(repair.estimatedCost)}</span></p><p className="mt-1 text-[11px] text-muted-foreground">Paid {money(repair.downPayment)} · <span className={repair.downPayment >= repair.estimatedCost ? "text-[hsl(161_45%_28%)]" : "text-accent"}>{repair.downPayment >= repair.estimatedCost ? "Settled" : `${money(Math.max(0, repair.estimatedCost - repair.downPayment))} due`}</span></p></div><div className="flex items-center justify-end gap-1"><select data-testid={`select-status-${repair.id}`} aria-label={`Update status for ${repair.ticketId}`} value={repair.status} onChange={(e) => updateStatus(repair, e.target.value as RepairStatus)} className="h-9 max-w-[132px] rounded-lg border border-input bg-background px-2 text-[11px] font-bold outline-none focus:border-primary"><option disabled>Update status</option>{statusOptions.map((status) => <option key={status}>{status}</option>)}</select><IconButton label={`View ${repair.ticketId}`} data-testid={`button-view-repair-${repair.id}`} onClick={() => setTicket(repair)}><FileText size={16} /></IconButton><IconButton label={`Record payment for ${repair.ticketId}`} data-testid={`button-payment-${repair.id}`} onClick={() => setPayment(repair)} className="text-primary hover:bg-primary/10"><CircleDollarSign size={16} /></IconButton>{role === "admin" && <IconButton label={`Delete ${repair.ticketId}`} data-testid={`button-delete-repair-${repair.id}`} onClick={() => removeRepair(repair)} className="text-destructive hover:bg-destructive/10"><Trash2 size={15} /></IconButton>}</div></div>)}</div>{!visible.length && <div data-testid="empty-repairs" className="px-6 py-16 text-center"><ClipboardList className="mx-auto text-muted-foreground/50" /><p className="mt-3 font-bold">No tickets in this view</p><p className="mt-1 text-sm text-muted-foreground">Try another status or start a new intake.</p></div>}</section>
    {editor && <RepairEditor repair={editor} onChange={setEditor} onClose={() => setEditor(null)} onSave={saveRepair} />}
     {ticket && <TicketModal repair={ticket} settings={db.settings} onClose={() => setTicket(null)} onEdit={() => { setTicket(null); setEditor(ticket); }} />}
     {payment && <PaymentModal repair={payment} onClose={() => setPayment(null)} onSave={recordPayment} />}</div>;
}

function RepairEditor({ repair, onChange, onClose, onSave }: { repair: Repair; onChange: (repair: Repair) => void; onClose: () => void; onSave: (repair: Repair) => void }) {
  const set = (field: keyof Repair, value: string | number) => onChange({ ...repair, [field]: value });
  return <Modal title={repair.id ? `Edit ${repair.ticketId}` : "New repair intake"} onClose={onClose}><div className="grid gap-4 sm:grid-cols-2"><Field label="Customer name"><Input data-testid="input-repair-customer" value={repair.customerName} onChange={(e: any) => set("customerName", e.target.value)} placeholder="e.g. Jordan Lee" /></Field><Field label="Phone"><Input data-testid="input-repair-phone" value={repair.phone} onChange={(e: any) => set("phone", e.target.value)} placeholder="(415) 555-0100" /></Field><Field label="Device"><Input data-testid="input-repair-device" value={repair.device} onChange={(e: any) => set("device", e.target.value)} placeholder="iPhone 13 Pro" /></Field><Field label="Estimate"><Input data-testid="input-repair-estimate" type="number" min="0" value={repair.estimatedCost} onChange={(e: any) => set("estimatedCost", Number(e.target.value))} /></Field><div className="sm:col-span-2"><Field label="What needs fixing?"><textarea data-testid="input-repair-issue" value={repair.issue} onChange={(e: any) => set("issue", e.target.value)} placeholder="Describe the problem in the customer's words..." className="min-h-[84px] w-full resize-none rounded-lg border border-input bg-background p-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" /></Field></div><Field label="Down payment"><Input data-testid="input-repair-down-payment" type="number" min="0" value={repair.downPayment} onChange={(e: any) => set("downPayment", Number(e.target.value))} /></Field><Field label="Starting status"><select data-testid="select-repair-status" value={repair.status} onChange={(e) => set("status", e.target.value)} className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-primary">{statusOptions.map((status) => <option key={status}>{status}</option>)}</select></Field></div><div className="mt-7 flex justify-end gap-2 border-t border-border pt-4"><Button data-testid="button-cancel-repair" variant="quiet" onClick={onClose}>Cancel</Button><Button data-testid="button-save-repair" disabled={!repair.customerName || !repair.device || !repair.issue} onClick={() => onSave(repair)}>{repair.id ? "Save changes" : "Create ticket"} <Check size={16} /></Button></div></Modal>;
}

function PaymentModal({ repair, onClose, onSave }: { repair: Repair; onClose: () => void; onSave: (amount: number) => void }) {
  const due = Math.max(0, repair.estimatedCost - repair.downPayment); const [amount, setAmount] = useState(String(due));
  return <Modal title={`Payment · ${repair.ticketId}`} onClose={onClose}><div className="rounded-xl bg-muted p-4"><p className="text-sm font-extrabold">{repair.customerName}</p><p className="mt-1 text-xs text-muted-foreground">{repair.device} · estimate {money(repair.estimatedCost)}</p><div className="mt-4 flex justify-between text-xs"><span>Already paid</span><b>{money(repair.downPayment)}</b></div><div className="mt-2 flex justify-between text-sm font-extrabold"><span>Balance due</span><b className="text-accent">{money(due)}</b></div></div><Field label="Payment amount"><Input data-testid="input-payment-amount" type="number" min="0" max={due} value={amount} onChange={(e: any) => setAmount(e.target.value)} /></Field><div className="mt-7 flex justify-end gap-2 border-t border-border pt-4"><Button data-testid="button-cancel-payment" variant="quiet" onClick={onClose}>Cancel</Button><Button data-testid="button-save-payment" disabled={due <= 0 || Number(amount) <= 0} onClick={() => onSave(Math.min(due, Number(amount)))}>Record payment <Check size={16} /></Button></div></Modal>;
}

function TicketModal({ repair, settings, onClose, onEdit }: { repair: Repair; settings: StoreSettings; onClose: () => void; onEdit: () => void }) {
  return <Modal title={`Ticket ${repair.ticketId}`} onClose={onClose}><div className="rounded-xl border border-border bg-background p-5"><div className="flex items-start justify-between"><div><p className="text-lg font-extrabold">{settings.name}</p><p className="mt-1 text-xs text-muted-foreground">{settings.phone}</p></div><StatusPill status={repair.status} /></div><div className="my-5 grid grid-cols-2 gap-4 border-y border-dashed border-border py-4 text-sm"><div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Customer</p><p className="mt-1 font-extrabold">{repair.customerName}</p><p className="text-xs text-muted-foreground">{repair.phone}</p></div><div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Device</p><p className="mt-1 font-extrabold">{repair.device}</p></div><div className="col-span-2"><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Reported issue</p><p className="mt-1">{repair.issue}</p></div></div><div className="flex justify-between text-sm"><span>Estimated total</span><b>{money(repair.estimatedCost)}</b></div><div className="mt-2 flex justify-between text-sm"><span>Paid to date</span><b className="text-[hsl(161_45%_28%)]">{money(repair.downPayment)}</b></div><div className="mt-4 flex justify-between border-t border-border pt-3 font-extrabold"><span>Balance</span><span>{money(Math.max(0, repair.estimatedCost - repair.downPayment))}</span></div></div><div className="mt-4 grid grid-cols-2 gap-2"><Button data-testid="button-edit-ticket" variant="outline" onClick={onEdit}><Pencil size={15} /> Edit ticket</Button><Button data-testid="button-print-ticket" variant="outline" onClick={() => window.print()}><Printer size={15} /> Print ticket</Button></div></Modal>;
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4"><div className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl md:p-7"><div className="mb-6 flex items-center justify-between"><h2 className="display text-2xl font-extrabold">{title}</h2><IconButton label={`Close ${title}`} data-testid="button-close-modal" onClick={onClose}><X size={19} /></IconButton></div>{children}</div></div>;
}

function SaleDetailsModal({ sale, onClose }: { sale: Sale; onClose: () => void }) {
  const fullDateTime = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeStyle: "short" }).format(new Date(sale.createdAt));
  return <Modal title="Transaction details" onClose={onClose}>
    <div data-testid={`modal-sale-details-${sale.id}`} className="space-y-5">
      <div className="grid gap-4 rounded-xl bg-muted/60 p-4 sm:grid-cols-2">
        <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Transaction ID</p><p data-testid="text-sale-detail-id" className="mono mt-1 break-all text-sm font-extrabold">{sale.id}</p></div>
        <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Type</p><p data-testid="text-sale-detail-type" className="mt-1 text-sm font-extrabold capitalize">{sale.type === "repair" ? "Repair payment" : "Product sale"}</p></div>
        <div className="sm:col-span-2"><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Date and time</p><p data-testid="text-sale-detail-date" className="mt-1 text-sm font-bold">{fullDateTime}</p></div>
      </div>
      {sale.type === "sale" ? <section>
        <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Items</h3>
        <div className="overflow-hidden rounded-xl border border-border">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 bg-muted/50 px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground"><span>Item details</span><span className="text-right">Line total</span></div>
          <div className="divide-y divide-border">{sale.items.map((item, index) => <div key={`${item.productId}-${index}`} data-testid={`row-sale-detail-item-${index}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-4 py-3 text-sm">
            <div className="min-w-0"><p className="truncate font-extrabold">{item.name}</p><p className="mt-1 text-xs text-muted-foreground">{item.quantity} × {money(item.unitPrice)}{item.discount > 0 && ` · ${money(item.discount)} discount each`}</p></div>
            <p className="self-center text-right font-bold">{money((item.unitPrice - item.discount) * item.quantity)}</p>
          </div>)}</div>
        </div>
      </section> : sale.repairDetails ? <section>
        <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Repair ticket details</h3>
        <div className="grid gap-4 rounded-xl border border-border bg-background p-4 sm:grid-cols-2">
          <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Ticket</p><p data-testid="text-sale-detail-ticket" className="mono mt-1 text-sm font-extrabold">{sale.repairDetails.ticketId}</p></div>
          <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Customer</p><p data-testid="text-sale-detail-customer" className="mt-1 text-sm font-extrabold">{sale.repairDetails.customerName}</p><p className="mt-0.5 text-xs text-muted-foreground">{sale.repairDetails.phone}</p></div>
          <div className="sm:col-span-2"><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Device / model</p><p data-testid="text-sale-detail-device" className="mt-1 text-sm font-extrabold">{sale.repairDetails.device}</p></div>
          <div className="sm:col-span-2"><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">What needs fixing</p><p data-testid="text-sale-detail-issue" className="mt-1 whitespace-pre-wrap text-sm">{sale.repairDetails.issue}</p></div>
          <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Repair estimate</p><p className="mt-1 text-sm font-bold">{money(sale.repairDetails.estimatedCost)}</p></div>
          <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Paid to date</p><p data-testid="text-sale-detail-paid-to-date" className="mt-1 text-sm font-bold">{money(sale.repairDetails.downPayment)}</p></div>
          <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Balance</p><p className="mt-1 text-sm font-bold">{money(Math.max(0, sale.repairDetails.estimatedCost - sale.repairDetails.downPayment))}</p></div>
          <div><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Status at payment</p><p className="mt-1 text-sm font-bold">{sale.repairDetails.status}</p></div>
        </div>
      </section> : <p data-testid="text-sale-detail-repair-note" className="rounded-xl border border-border bg-background p-4 text-xs leading-5 text-muted-foreground">This older repair payment record has no saved link to a repair ticket. New repair payments include the customer, device, issue, and ticket details.</p>}
      <div className="space-y-2 border-t border-border pt-4">
        <div className="flex justify-between text-sm"><span className="text-muted-foreground">{sale.type === "repair" ? "Amount charged" : "Total"}</span><strong data-testid="text-sale-detail-total">{money(sale.total)}</strong></div>
        <div className="flex justify-between text-sm"><span className="text-muted-foreground">Gross profit</span><strong data-testid="text-sale-detail-profit">{money(sale.profit)}</strong></div>
      </div>
      <div className="flex justify-end border-t border-border pt-4"><Button data-testid="button-close-sale-details" variant="quiet" onClick={onClose}>Close</Button></div>
    </div>
  </Modal>;
}

function SaleItemEditorModal({ saleId, item, onClose, onSave }: { saleId: string; item: SaleItem; onClose: () => void; onSave: (item: SaleItem) => void }) {
  const [name, setName] = useState(item.name);
  const [quantity, setQuantity] = useState(String(item.quantity));
  const [unitPrice, setUnitPrice] = useState(String(item.unitPrice));
  const [discount, setDiscount] = useState(String(item.discount));
  const [error, setError] = useState("");
  const save = () => {
    const nextQuantity = Number(quantity);
    const nextUnitPrice = Number(unitPrice);
    const nextDiscount = Number(discount);
    if (!name.trim() || !Number.isInteger(nextQuantity) || nextQuantity < 1 || !Number.isFinite(nextUnitPrice) || nextUnitPrice < 0 || !Number.isFinite(nextDiscount) || nextDiscount < 0 || nextDiscount > nextUnitPrice) {
      setError("Enter a name, a whole quantity of at least 1, a valid price, and a discount no greater than the price.");
      return;
    }
    onSave({ ...item, name: name.trim(), quantity: nextQuantity, unitPrice: nextUnitPrice, discount: nextDiscount });
  };
  return <Modal title={`Edit sale item · ${saleId}`} onClose={onClose}>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2"><Field label="Item name"><Input data-testid="input-edit-sale-item-name" value={name} onChange={(event: any) => setName(event.target.value)} /></Field></div>
      <Field label="Quantity"><Input data-testid="input-edit-sale-item-quantity" type="number" min="1" step="1" value={quantity} onChange={(event: any) => setQuantity(event.target.value)} /></Field>
      <Field label="Unit price"><Input data-testid="input-edit-sale-item-price" type="number" min="0" step="0.01" value={unitPrice} onChange={(event: any) => setUnitPrice(event.target.value)} /></Field>
      <Field label="Discount per item"><Input data-testid="input-edit-sale-item-discount" type="number" min="0" step="0.01" value={discount} onChange={(event: any) => setDiscount(event.target.value)} /></Field>
    </div>
    {error && <p data-testid="text-edit-sale-item-error" className="mt-4 text-xs font-bold text-destructive">{error}</p>}
    <p className="mt-4 rounded-xl bg-muted p-3 text-xs leading-5 text-muted-foreground">Changing quantity adjusts inventory. The sale total and profit will be recalculated for this item.</p>
    <div className="mt-7 flex justify-end gap-2 border-t border-border pt-4"><Button variant="quiet" onClick={onClose}>Cancel</Button><Button data-testid="button-save-sale-item" onClick={save}>Save item <Check size={16} /></Button></div>
  </Modal>;
}

function AnalyticsPage({ db, updateDb, notify, role }: { db: Database; updateDb: (fn: (db: Database) => Database) => void; notify: (message: string) => void; role: Role }) {
  const [from, setFrom] = useState(lastWeekIso()); const [to, setTo] = useState(todayIso()); const [preset, setPreset] = useState("week"); const [editingItem, setEditingItem] = useState<{ saleId: string; item: SaleItem } | null>(null); const [viewingSale, setViewingSale] = useState<Sale | null>(null);
  const setRange = (next: string) => { const end = new Date(); const start = new Date(end); if (next === "week") start.setDate(end.getDate() - end.getDay()); if (next === "month") start.setDate(1); if (next === "year") start.setMonth(0, 1); setFrom(start.toISOString().slice(0, 10)); setTo(end.toISOString().slice(0, 10)); setPreset(next); };
  const filtered = db.sales.filter((sale) => { const date = sale.createdAt.slice(0, 10); return date >= from && date <= to; });
  const revenue = filtered.reduce((sum, sale) => sum + sale.total, 0);
  const profit = filtered.reduce((sum, sale) => sum + sale.profit, 0);
  const salesOnly = filtered.filter((sale) => sale.type === "sale");
  const repairOnly = filtered.filter((sale) => sale.type === "repair");
  const salesTotal = salesOnly.reduce((sum, sale) => sum + sale.total, 0);
  const repairTotal = repairOnly.reduce((sum, sale) => sum + sale.total, 0);
  const exportCsv = () => { const rows = [["Sale ID", "Type", "Items", "Total", "Profit", "Created"], ...filtered.map((sale) => [sale.id, sale.type, sale.items.map((item) => `${item.quantity} x ${item.name}`).join(" | "), sale.total.toFixed(2), sale.profit.toFixed(2), sale.createdAt])]; const blob = new Blob([rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n")], { type: "text/csv" }); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `repair-shop-sales-${from}-to-${to}.csv`; anchor.click(); URL.revokeObjectURL(url); };
  const saveSaleItem = (updatedItem: SaleItem) => {
    if (role !== "admin" || !editingItem) return;
    const sale = db.sales.find((record) => record.id === editingItem.saleId);
    const oldItem = sale?.items.find((line) => line.productId === editingItem.item.productId);
    if (!sale || sale.type !== "sale" || !oldItem) { notify("This sale item is no longer available."); setEditingItem(null); return; }
    const product = db.products.find((entry) => entry.id === oldItem.productId);
    const quantityChange = updatedItem.quantity - oldItem.quantity;
    if (quantityChange !== 0 && !product) { notify("This item is no longer in inventory, so its quantity cannot be changed."); return; }
    if (quantityChange > 0 && product && product.stock < quantityChange) { notify(`Only ${product.stock} additional unit${product.stock === 1 ? "" : "s"} available in inventory.`); return; }
    const oldLineTotal = (oldItem.unitPrice - oldItem.discount) * oldItem.quantity;
    const nextLineTotal = (updatedItem.unitPrice - updatedItem.discount) * updatedItem.quantity;
    const costPrice = product?.costPrice ?? 0;
    const oldLineProfit = (oldItem.unitPrice - oldItem.discount - costPrice) * oldItem.quantity;
    const nextLineProfit = (updatedItem.unitPrice - updatedItem.discount - costPrice) * updatedItem.quantity;
    const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
    const taxMultiplier = 1 + db.settings.taxRate / 100;
    updateDb((current) => ({
      ...current,
      products: current.products.map((entry) => entry.id !== oldItem.productId || quantityChange === 0 ? entry : { ...entry, stock: entry.stock - quantityChange }),
      sales: current.sales.map((record) => record.id !== sale.id ? record : {
        ...record,
        total: Math.max(0, roundMoney(record.total + (nextLineTotal - oldLineTotal) * taxMultiplier)),
        profit: roundMoney(record.profit + nextLineProfit - oldLineProfit),
        items: record.items.map((line) => line.productId === oldItem.productId ? updatedItem : line),
      }),
    }));
    setEditingItem(null);
    notify("Sale item updated and inventory adjusted.");
  };
  const deleteSale = (sale: Sale) => {
    if (role !== "admin") return;
    const restoreCount = sale.type === "sale" ? sale.items.reduce((sum, item) => sum + (db.products.some((product) => product.id === item.productId) ? item.quantity : 0), 0) : 0;
    const restoreText = restoreCount ? ` ${restoreCount} sold unit${restoreCount === 1 ? "" : "s"} will be returned to inventory.` : "";
    if (!window.confirm(`Delete ${sale.type} record ${sale.id}? This cannot be undone.${restoreText}`)) return;
    updateDb((current) => {
      const currentSale = current.sales.find((record) => record.id === sale.id);
      if (!currentSale) return current;
      const stockToRestore = new Map<string, number>();
      if (currentSale.type === "sale") currentSale.items.forEach((item) => { if (current.products.some((product) => product.id === item.productId)) stockToRestore.set(item.productId, (stockToRestore.get(item.productId) || 0) + item.quantity); });
      return {
        ...current,
        products: current.products.map((product) => ({ ...product, stock: product.stock + (stockToRestore.get(product.id) || 0) })),
        sales: current.sales.filter((record) => record.id !== sale.id),
      };
    });
    notify(`${sale.type === "sale" ? "Sale" : "Repair"} record deleted${restoreCount ? " and inventory restored" : ""}.`);
  };
  return <div className="animate-rise">
    <PageHeading eyebrow="Back office / 03" title="Sales reports" detail="View and print sales by date, week, month, or year." action={<div className="flex flex-wrap gap-2"><Button data-testid="button-print-sales-report" variant="outline" onClick={() => window.print()}><Printer size={16} /> Print report</Button><Button data-testid="button-export-csv" variant="outline" onClick={exportCsv}><Download size={16} /> Export CSV</Button></div>} />
    <section className="mb-5 rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap gap-2"><Button data-testid="button-report-week" variant={preset === "week" ? "primary" : "outline"} onClick={() => setRange("week")}>This week</Button><Button data-testid="button-report-month" variant={preset === "month" ? "primary" : "outline"} onClick={() => setRange("month")}>This month</Button><Button data-testid="button-report-year" variant={preset === "year" ? "primary" : "outline"} onClick={() => setRange("year")}>This year</Button></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2"><Field label="From"><Input data-testid="input-analytics-from" type="date" value={from} onChange={(event: any) => { setFrom(event.target.value); setPreset("custom"); }} /></Field><Field label="To"><Input data-testid="input-analytics-to" type="date" value={to} onChange={(event: any) => { setTo(event.target.value); setPreset("custom"); }} /></Field></div>
    </section>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Stat label="Gross sales" value={money(revenue)} caption={`${filtered.length} transactions`} icon={CircleDollarSign} />
      <Stat label="Gross profit" value={money(profit)} caption={`${revenue ? ((profit / revenue) * 100).toFixed(1) : "0.0"}% margin`} icon={BarChart3} accent="teal" />
      <Stat label="Sales total" value={money(salesTotal)} caption={`${salesOnly.length} product sales`} icon={Package} />
      <Stat label="Repair total" value={money(repairTotal)} caption={`${repairOnly.length} repair records`} icon={Wrench} accent="accent" />
    </div>
    <section className="mt-5 overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border p-5"><div><h2 className="font-extrabold">Sales report</h2><p className="mt-1 text-xs text-muted-foreground">{from} to {to}</p></div><History size={18} className="text-muted-foreground" /></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm">
        <thead className="border-b border-border bg-muted/40 text-[10px] uppercase tracking-wider text-muted-foreground"><tr><th className="px-5 py-3">Sale</th><th className="px-5 py-3">Items</th><th className="px-5 py-3">Type</th><th className="px-5 py-3">Date</th><th className="px-5 py-3 text-right">Total</th>{role === "admin" && <th className="px-5 py-3 text-right">Actions</th>}</tr></thead>
        <tbody className="divide-y divide-border">{filtered.map((sale) => <tr key={sale.id} data-testid={`row-report-sale-${sale.id}`}>
          <td className="px-5 py-3 align-top font-bold">{sale.id}</td>
          <td className="max-w-[420px] px-5 py-3 align-top text-muted-foreground">{sale.type === "repair" ? "Repair service" : <div className="space-y-2">{sale.items.map((item) => <div key={item.productId} className="flex items-center justify-between gap-3"><span className="min-w-0 truncate">{item.quantity} × {item.name} <span className="text-[11px]">({money(item.unitPrice - item.discount)} each)</span></span>{role === "admin" && <IconButton label={`Edit ${item.name} in ${sale.id}`} data-testid={`button-edit-sale-item-${sale.id}-${item.productId}`} className="h-7 w-7 shrink-0" onClick={() => setEditingItem({ saleId: sale.id, item })}><Pencil size={13} /></IconButton>}</div>)}</div>}</td>
          <td className="px-5 py-3 align-top capitalize text-muted-foreground">{sale.type}</td>
          <td className="px-5 py-3 align-top text-muted-foreground">{formatDateTime(sale.createdAt)}</td>
          <td className="px-5 py-3 align-top text-right font-extrabold">{money(sale.total)}</td>
          {role === "admin" && <td className="px-5 py-3 align-top text-right"><div className="flex justify-end gap-1"><IconButton label={`View ${sale.type} record ${sale.id}`} data-testid={`button-view-report-sale-${sale.id}`} onClick={() => setViewingSale(sale)}><Eye size={15} /></IconButton><IconButton label={`Delete ${sale.type} record ${sale.id}`} data-testid={`button-delete-report-sale-${sale.id}`} className="text-destructive hover:bg-destructive/10" onClick={() => deleteSale(sale)}><Trash2 size={15} /></IconButton></div></td>}
        </tr>)}</tbody>
      </table></div>
      {!filtered.length && <p data-testid="empty-analytics" className="py-14 text-center text-sm text-muted-foreground">No sales in this date range.</p>}
    </section>
    {editingItem && <SaleItemEditorModal key={`${editingItem.saleId}-${editingItem.item.productId}`} saleId={editingItem.saleId} item={editingItem.item} onClose={() => setEditingItem(null)} onSave={saveSaleItem} />}
    {viewingSale && <SaleDetailsModal sale={viewingSale} onClose={() => setViewingSale(null)} />}
  </div>;
}

function UserSecurityPanel({ db, currentUser, updateDb, notify, onUserUpdated }: { db: Database; currentUser: Staff; updateDb: (fn: (db: Database) => Database) => void; notify: (message: string) => void; onUserUpdated: (user: Staff) => void }) {
  const [currentPassword, setCurrentPassword] = useState(""); const [newPassword, setNewPassword] = useState(""); const [resetQuestion, setResetQuestion] = useState(currentUser.resetQuestion); const [resetAnswer, setResetAnswer] = useState(""); const [error, setError] = useState("");
  useEffect(() => { setResetQuestion(currentUser.resetQuestion); }, [currentUser.resetQuestion]);
  const saveSecurity = async () => {
    if (newPassword.length < 4) { setError("New password must be at least 4 characters."); return; }
    if (!resetQuestion.trim() || !resetAnswer.trim()) { setError("Add both a recovery question and answer."); return; }
    if ((await hashSecret(currentPassword)) !== currentUser.passwordHash) { setError("Current password is incorrect."); return; }
    const updated = { ...currentUser, passwordHash: await hashSecret(newPassword), resetQuestion: resetQuestion.trim(), resetAnswerHash: await hashSecret(resetAnswer.trim().toLowerCase()) };
    updateDb((current) => ({ ...current, staff: current.staff.map((member) => member.id === updated.id ? updated : member) })); onUserUpdated(updated); setCurrentPassword(""); setNewPassword(""); setResetAnswer(""); setError(""); notify("Admin password and recovery details saved.");
  };
  const clearTrialRecords = () => {
    if (currentUser.role !== "admin") return;
    const repairCount = db.repairs.length;
    const saleCount = db.sales.length;
    if (!repairCount && !saleCount) { notify("There are no repair or sales records to clear."); return; }
    if (!window.confirm(`Clear ${repairCount} repair ticket${repairCount === 1 ? "" : "s"} and ${saleCount} sales record${saleCount === 1 ? "" : "s"}? This cannot be undone.`)) return;
    updateDb((current) => ({ ...current, repairs: [], sales: [] }));
    notify("Trial repair and sales records were cleared.");
  };
  return <><section className="mt-5 rounded-2xl border border-border bg-card p-5 md:p-6"><div className="mb-6 flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-primary"><ShieldCheck size={19} /></div><div><h2 className="font-extrabold">Admin password & recovery</h2><p className="text-xs text-muted-foreground">Set a new password and recovery question for {currentUser.username}.</p></div></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Current password"><Input data-testid="input-current-admin-password" type="password" value={currentPassword} onChange={(e: any) => setCurrentPassword(e.target.value)} /></Field><Field label="New password" hint="At least 4 characters."><Input data-testid="input-new-admin-password" type="password" value={newPassword} onChange={(e: any) => setNewPassword(e.target.value)} /></Field><div className="sm:col-span-2"><Field label="Recovery question"><Input data-testid="input-admin-recovery-question" value={resetQuestion} onChange={(e: any) => setResetQuestion(e.target.value)} placeholder="e.g. What is the name of our first shop?" /></Field></div><div className="sm:col-span-2"><Field label="Recovery answer"><Input data-testid="input-admin-recovery-answer" value={resetAnswer} onChange={(e: any) => setResetAnswer(e.target.value)} placeholder="Only the Admin should know this answer" /></Field></div></div>{error && <p data-testid="text-admin-security-error" className="mt-4 text-xs font-bold text-destructive">{error}</p>}<Button data-testid="button-save-admin-security" onClick={() => void saveSecurity()} className="mt-6">Save password & recovery <Check size={16} /></Button></section><section data-testid="section-data-management" className="mt-5 rounded-2xl border border-destructive/25 bg-card p-5 md:p-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-destructive/10 text-destructive"><Trash2 size={19} /></div><div><h2 className="font-extrabold">Clear trial records</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">Remove repair tickets and sales history from the demo database. Inventory, user accounts, and store settings will stay in place.</p><p className="mt-2 text-xs font-bold text-destructive">{db.repairs.length} repair ticket{db.repairs.length === 1 ? "" : "s"} · {db.sales.length} sales record{db.sales.length === 1 ? "" : "s"}</p></div></div><Button data-testid="button-clear-trial-records" variant="danger" disabled={!db.repairs.length && !db.sales.length} onClick={clearTrialRecords}><Trash2 size={16} /> Clear records</Button></div></section></>;
}

function UserEditorModal({ user, users, onClose, onSave }: { user: Staff; users: Staff[]; onClose: () => void; onSave: (user: Staff) => void }) {
  const [draft, setDraft] = useState({ name: user.name, username: user.username, role: user.role, active: user.active, password: "" }); const set = (field: string, value: string | boolean) => setDraft((current) => ({ ...current, [field]: value }));
  const usernameTaken = users.some((member) => member.id !== user.id && member.username.toLowerCase() === draft.username.trim().toLowerCase());
  const valid = draft.name.trim() && draft.username.trim() && !usernameTaken && (!draft.password || draft.password.length >= 4);
  const save = async () => onSave({ ...user, name: draft.name.trim(), username: draft.username.trim().toUpperCase(), role: draft.role, active: draft.active, passwordHash: draft.password ? await hashSecret(draft.password) : user.passwordHash });
  return <Modal title={`Edit ${user.name}`} onClose={onClose}><div className="grid gap-4"><Field label="Display name"><Input data-testid="input-edit-user-name" value={draft.name} onChange={(e: any) => set("name", e.target.value)} /></Field><Field label="Username"><Input data-testid="input-edit-user-username" value={draft.username} onChange={(e: any) => set("username", e.target.value.toUpperCase())} />{usernameTaken && <span className="font-normal normal-case tracking-normal text-destructive">That username is already in use.</span>}</Field><Field label="New password" hint="Leave blank to keep the current password."><Input data-testid="input-edit-user-password" type="password" value={draft.password} onChange={(e: any) => set("password", e.target.value)} /></Field><Field label="Permission"><select data-testid="select-edit-user-role" value={draft.role} onChange={(e) => set("role", e.target.value as Role)} className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"><option value="cashier">Staff</option><option value="admin">Admin</option></select></Field><label className="flex items-center gap-3 rounded-xl border border-border p-3 text-sm font-bold"><input data-testid="checkbox-edit-user-active" type="checkbox" checked={draft.active} onChange={(e: any) => set("active", e.target.checked)} className="h-4 w-4 accent-[hsl(42_88%_55%)]" /> Account is active</label></div><div className="mt-7 flex justify-end gap-2 border-t border-border pt-4"><Button variant="quiet" onClick={onClose}>Cancel</Button><Button data-testid="button-save-edit-user" disabled={!valid} onClick={() => void save()}>Save user <Check size={16} /></Button></div></Modal>;
}

function SettingsPage({ db, updateDb, notify, currentUser, onUserUpdated }: { db: Database; updateDb: (fn: (db: Database) => Database) => void; notify: (message: string) => void; currentUser: Staff; onUserUpdated: (user: Staff) => void }) {
  const [settings, setSettings] = useState(db.settings); const [staffEditor, setStaffEditor] = useState(false); const [userEditor, setUserEditor] = useState<Staff | null>(null); const [newStaff, setNewStaff] = useState({ name: "", username: "", password: "staff", role: "cashier" as Role });
  useEffect(() => setSettings(db.settings), [db.settings]);
  const saveSettings = () => { updateDb((current) => ({ ...current, settings })); notify(`Store preferences saved ${isDesktop() ? "to the desktop database." : "locally."}`); };
  const addStaff = async () => { const name = newStaff.name.trim(); const username = newStaff.username.trim().toUpperCase(); if (!name || !username || newStaff.password.length < 4) return; if (db.staff.some((member) => member.username.toLowerCase() === username.toLowerCase())) { notify("That username is already in use."); return; } const member: Staff = { id: `st-${Date.now()}`, name, username, role: newStaff.role, active: true, passwordHash: await hashSecret(newStaff.password), resetQuestion: "", resetAnswerHash: "" }; updateDb((current) => ({ ...current, staff: [...current.staff, member] })); setNewStaff({ name: "", username: "", password: "staff", role: "cashier" }); setStaffEditor(false); notify(`${member.name} added to the team.`); };
  const saveUser = (user: Staff) => { updateDb((current) => ({ ...current, staff: current.staff.map((member) => member.id === user.id ? user : member) })); if (user.id === currentUser.id) onUserUpdated(user); setUserEditor(null); notify(`${user.name}'s account was updated.`); };
  const deleteUser = (user: Staff) => { if (user.role === "admin") { notify("Admin accounts cannot be deleted."); return; } if (user.id === currentUser.id) { notify("You cannot delete the account currently in use."); return; } if (!window.confirm(`Delete ${user.name}'s account?`)) return; updateDb((current) => ({ ...current, staff: current.staff.filter((member) => member.id !== user.id) })); notify(`${user.name}'s account was deleted.`); };
  const clearTrialRecords = () => {
    if (currentUser.role !== "admin") return;
    const repairCount = db.repairs.length;
    const saleCount = db.sales.length;
    if (!repairCount && !saleCount) { notify("There are no repair or sales records to clear."); return; }
    if (!window.confirm(`Clear ${repairCount} repair ticket${repairCount === 1 ? "" : "s"} and ${saleCount} sales record${saleCount === 1 ? "" : "s"}? This cannot be undone.`)) return;
    updateDb((current) => ({ ...current, repairs: [], sales: [] }));
    notify("Trial repair and sales records were cleared.");
  };
  return <div className="animate-rise"><PageHeading eyebrow="Control room / 04" title="Settings" detail="Tune the desk to the way your shop actually runs." action={<span className="flex items-center gap-2 text-xs font-bold text-muted-foreground"><Check size={15} className="text-[hsl(158_60%_47%)]" /> Changes stay on this device</span>} /><div className="grid gap-5 lg:grid-cols-[1.15fr_.85fr]"><section className="rounded-2xl border border-border bg-card p-5 md:p-6"><div className="mb-6 flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-primary"><Store size={19} /></div><div><h2 className="font-extrabold">Store profile</h2><p className="text-xs text-muted-foreground">Printed on tickets and receipts.</p></div></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Store name"><Input data-testid="input-store-name" value={settings.name} onChange={(e: any) => setSettings({ ...settings, name: e.target.value })} /></Field><Field label="Phone"><Input data-testid="input-store-phone" value={settings.phone} onChange={(e: any) => setSettings({ ...settings, phone: e.target.value })} /></Field><div className="sm:col-span-2"><Field label="Address"><Input data-testid="input-store-address" value={settings.address} onChange={(e: any) => setSettings({ ...settings, address: e.target.value })} /></Field></div><Field label="Sales tax" hint="Applied to checkout totals."><div className="relative"><Input data-testid="input-store-tax" type="number" value={settings.taxRate} onChange={(e: any) => setSettings({ ...settings, taxRate: Number(e.target.value) })} className="pr-8" /><span className="absolute right-3 top-2.5 text-sm text-muted-foreground">%</span></div></Field><div className="sm:col-span-2"><Field label="Receipt footer"><Input data-testid="input-receipt-footer" value={settings.receiptFooter} onChange={(e: any) => setSettings({ ...settings, receiptFooter: e.target.value })} /></Field></div></div><Button data-testid="button-save-settings" onClick={saveSettings} className="mt-7">Save store profile <Check size={16} /></Button></section><section className="rounded-2xl border border-border bg-card p-5 md:p-6"><div className="mb-6 flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-accent/12 text-accent"><Settings2 size={19} /></div><div><h2 className="font-extrabold">Desk preferences</h2><p className="text-xs text-muted-foreground">Small choices for a faster counter.</p></div></div><label className="flex cursor-pointer items-center justify-between gap-4 border-b border-border py-4"><span><span className="block text-sm font-bold">Auto-print receipts</span><span className="mt-1 block text-xs text-muted-foreground">Open the print dialog after checkout.</span></span><input data-testid="toggle-auto-print" type="checkbox" checked={settings.autoPrint} onChange={(e: any) => setSettings({ ...settings, autoPrint: e.target.checked })} className="h-5 w-5 accent-[hsl(42_88%_55%)]" /></label><div className="mt-5 rounded-xl bg-muted p-4"><div className="flex gap-3"><ShieldCheck size={17} className="mt-0.5 shrink-0 text-primary" /><div><p className="text-xs font-extrabold">Local-first mode</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Inventory, tickets, and sales are saved {isDesktop() ? "in the desktop database" : "in this browser"}. Nothing leaves the desk.</p></div></div></div></section></div><UserSecurityPanel db={db} currentUser={currentUser} updateDb={updateDb} notify={notify} onUserUpdated={onUserUpdated} /><section className="mt-5 rounded-2xl border border-border bg-card"><div className="flex items-center justify-between border-b border-border p-5 md:p-6"><div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-[hsl(211_45%_91%)] text-[hsl(213_48%_34%)]"><Users size={19} /></div><div><h2 className="font-extrabold">User access</h2><p className="text-xs text-muted-foreground">Create named Admin or Staff accounts with their own login details.</p></div></div><Button data-testid="button-add-staff" variant="outline" onClick={() => setStaffEditor(true)}><Plus size={16} /> Add user</Button></div><div className="grid gap-3 p-5 md:grid-cols-2 md:p-6">{db.staff.map((member) => <div key={member.id} data-testid={`row-staff-${member.id}`} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-extrabold text-muted-foreground">{member.name.split(" ").map((part) => part[0]).join("").slice(0, 2)}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-extrabold">{member.name}</p><p className="mt-0.5 text-xs text-muted-foreground">{member.username} · {member.role === "admin" ? "Admin" : "Staff"}</p></div><div className="flex items-center gap-1"><IconButton label={`Edit ${member.name}`} data-testid={`button-edit-staff-${member.id}`} onClick={() => setUserEditor(member)}><Pencil size={14} /></IconButton><button data-testid={`button-toggle-staff-${member.id}`} onClick={() => updateDb((current) => ({ ...current, staff: current.staff.map((item) => item.id === member.id ? { ...item, active: !item.active } : item) }))} className={cx("rounded-full px-2.5 py-1 text-[10px] font-extrabold", member.active ? "bg-[hsl(159_30%_89%)] text-[hsl(161_45%_28%)]" : "bg-muted text-muted-foreground")}>{member.active ? "Active" : "Paused"}</button><IconButton label={`Delete ${member.name}`} data-testid={`button-delete-staff-${member.id}`} className="text-destructive hover:bg-destructive/10" onClick={() => deleteUser(member)}><Trash2 size={14} /></IconButton></div></div>)}</div></section>{staffEditor && <Modal title="Add user" onClose={() => setStaffEditor(false)}><div className="grid gap-4"><Field label="Display name"><Input data-testid="input-new-staff-name" value={newStaff.name} onChange={(e: any) => setNewStaff({ ...newStaff, name: e.target.value })} placeholder="e.g. Maria Santos" /></Field><Field label="Username"><Input data-testid="input-new-staff-username" value={newStaff.username} onChange={(e: any) => setNewStaff({ ...newStaff, username: e.target.value.toUpperCase() })} placeholder="e.g. MARIA" /></Field><Field label="Initial password"><Input data-testid="input-new-staff-password" type="password" value={newStaff.password} onChange={(e: any) => setNewStaff({ ...newStaff, password: e.target.value })} /></Field><Field label="Role"><select data-testid="select-new-staff-role" value={newStaff.role} onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value as Role })} className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"><option value="cashier">Staff</option><option value="admin">Admin</option></select></Field></div><div className="mt-7 flex justify-end gap-2 border-t border-border pt-4"><Button data-testid="button-cancel-new-staff" variant="quiet" onClick={() => setStaffEditor(false)}>Cancel</Button><Button data-testid="button-save-new-staff" disabled={!newStaff.name.trim() || !newStaff.username.trim() || newStaff.password.length < 4} onClick={() => void addStaff()}>Add user <Check size={16} /></Button></div></Modal>}{userEditor && <UserEditorModal user={userEditor} users={db.staff} onClose={() => setUserEditor(null)} onSave={saveUser} />}</div>;
}

function AccessDenied() { return <div className="grid min-h-[60vh] place-items-center"><div className="max-w-sm rounded-2xl border border-border bg-card p-8 text-center"><ShieldCheck className="mx-auto text-accent" size={32} /><h1 className="display mt-4 text-2xl font-extrabold">Admin access only</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Sales profit, exports, and staff controls are kept off the cashier desk.</p><Link href="/" data-testid="link-back-checkout" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">Back to checkout</Link></div></div>; }

function AppContent() {
  const [currentUser, setCurrentUser] = useState<Staff | null>(null); const [db, setDb] = useState<Database | null>(null); const [loadError, setLoadError] = useState(""); const [notice, setNotice] = useState(""); const hydrated = useRef(false);
  const [colorTheme, setColorTheme] = useState<ColorThemePreference>(() => { const preference = loadColorThemePreference(); applyColorTheme(preference); return preference; });
  useEffect(() => { let mounted = true; loadDatabase().then((loaded) => { if (!mounted) return; hydrated.current = true; setDb(loaded); const sessionId = getSessionUserId(); const sessionUser = loaded.staff.find((user) => user.id === sessionId && user.active); if (sessionUser) setCurrentUser(sessionUser); }).catch((error) => { if (mounted) setLoadError(error instanceof Error ? error.message : "Unable to load the shop database."); }); return () => { mounted = false; }; }, []);
  useEffect(() => { if (!db || !hydrated.current) return; saveDatabase(db).catch(() => setNotice("Could not save the latest changes.")); }, [db]);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(""), 3000); return () => window.clearTimeout(timer); }, [notice]);
  const updateDb = (fn: (db: Database) => Database) => setDb((current) => current ? fn(current) : current); const notify = (message: string) => setNotice(message);
  const updateCurrentUser = (user: Staff) => { updateDb((current) => ({ ...current, staff: current.staff.map((member) => member.id === user.id ? user : member) })); setCurrentUser(user); };
  if (loadError) return <main className="grid min-h-[100dvh] place-items-center bg-background p-6 text-foreground"><div className="max-w-md rounded-2xl border border-destructive/25 bg-card p-7 text-center"><h1 className="display text-2xl font-extrabold">Workspace unavailable</h1><p className="mt-3 text-sm leading-6 text-muted-foreground">{loadError}</p></div></main>;
  if (!db) return <main className="grid min-h-[100dvh] place-items-center bg-background text-muted-foreground"><p className="text-sm font-bold">Loading shop workspace…</p></main>;
  if (!currentUser) return <Login users={db.staff} onLogin={(user) => { saveSessionUserId(user.id); setCurrentUser(user); }} onUserUpdated={updateCurrentUser} />;
  const role = currentUser.role;
  return <Shell role={role} db={db} currentUser={currentUser} colorTheme={colorTheme} onColorThemeChange={(preference) => { setColorTheme(preference); saveColorThemePreference(preference); applyColorTheme(preference); }} onLogout={() => { saveSessionUserId(null); setCurrentUser(null); }}><Switch><Route path="/"><PosPage db={db} updateDb={updateDb} notify={notify} role={role} /></Route><Route path="/repairs"><RepairPage db={db} updateDb={updateDb} notify={notify} role={role} /></Route><Route path="/analytics">{role === "admin" ? <AnalyticsPage db={db} updateDb={updateDb} notify={notify} role={role} /> : <AccessDenied />}</Route><Route path="/settings">{role === "admin" ? <SettingsPage db={db} updateDb={updateDb} notify={notify} currentUser={currentUser} onUserUpdated={updateCurrentUser} /> : <AccessDenied />}</Route><Route component={NotFound} /></Switch>{notice && <div data-testid="status-toast" className="fixed bottom-5 right-5 z-[60] flex max-w-sm items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm font-bold shadow-xl"><div className="grid h-6 w-6 place-items-center rounded-full bg-[hsl(159_30%_89%)] text-[hsl(161_45%_28%)]"><Check size={14} /></div>{notice}</div>}</Shell>;
}

function Router() { return <ErrorBoundary resetKey={location.pathname}><AppContent /></ErrorBoundary>; }
function App() {
  const desktop = isDesktop();
  const routerBase = desktop ? "" : import.meta.env.BASE_URL.replace(/\/$/, "");
  return <QueryClientProvider client={queryClient}><TooltipProvider><WouterRouter hook={desktop ? useHashLocation : undefined} base={routerBase}><Router /></WouterRouter><Toaster /></TooltipProvider></QueryClientProvider>;
}
export default App;
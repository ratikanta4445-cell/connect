import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const $ = (id) => document.getElementById(id);
const els = {
  authView: $("authView"),
  chatView: $("chatView"),
  authForm: $("authForm"),
  authTitle: $("authTitle"),
  authSubtitle: $("authSubtitle"),
  authEyebrow: $("authEyebrow"),
  signupFields: $("signupFields"),
  displayName: $("displayName"),
  username: $("username"),
  email: $("email"),
  password: $("password"),
  authSubmit: $("authSubmit"),
  authMessage: $("authMessage"),
  switchPrompt: $("switchPrompt"),
  switchAuth: $("switchAuth"),
  myAvatar: $("myAvatar"),
  myDisplayName: $("myDisplayName"),
  myUsername: $("myUsername"),
  editProfileBtn: $("editProfileBtn"),
  profileChevron: $("profileChevron"),
  profilePanel: $("profilePanel"),
  closeProfileBtn: $("closeProfileBtn"),
  profileForm: $("profileForm"),
  profileDisplayName: $("profileDisplayName"),
  profileUsername: $("profileUsername"),
  profileBio: $("profileBio"),
  profileAvatarUrl: $("profileAvatarUrl"),
  profileAvatarPreview: $("profileAvatarPreview"),
  profileMessage: $("profileMessage"),
  peopleSearch: $("peopleSearch"),
  peopleList: $("peopleList"),
  signOutBtn: $("signOutBtn"),
  chatHeader: $("chatHeader"),
  welcomePanel: $("welcomePanel"),
  messagesArea: $("messagesArea"),
  messageForm: $("messageForm"),
  messageInput: $("messageInput"),
  toast: $("toast"),
};

let supabase;
let session = null;
let myProfile = null;
let activePerson = null;
let people = [];
let messageChannel = null;
let authMode = "signin";
let searchTimer = null;
let toastTimer = null;
let currentMessages = [];

function showMessage(element, text, isError = false) {
  element.textContent = text;
  element.classList.remove("hidden", "error");
  if (isError) element.classList.add("error");
}
function clearMessage(element) {
  element.textContent = "";
  element.classList.add("hidden");
  element.classList.remove("error");
}
function showToast(text) {
  els.toast.textContent = text;
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 3200);
}
function initials(name = "?") {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] || "")
      .join("")
      .toUpperCase() || "?"
  );
}
function setAvatar(element, person, large = false) {
  element.innerHTML = "";
  if (person?.avatar_url) {
    const img = document.createElement("img");
    img.src = person.avatar_url;
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    img.onerror = () => {
      element.textContent = initials(person.display_name || person.username);
    };
    element.appendChild(img);
  } else {
    element.textContent = initials(
      person?.display_name || person?.username || "?",
    );
  }
}
function validUsername(value) {
  return /^[a-zA-Z0-9_]{3,24}$/.test(value);
}
function formatTime(value) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}
function formatDay(value) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function setAuthMode(mode) {
  authMode = mode;
  clearMessage(els.authMessage);
  const signup = mode === "signup";
  els.signupFields.classList.toggle("hidden", !signup);
  els.displayName.required = signup;
  els.username.required = signup;
  els.authEyebrow.textContent = signup
    ? "JOIN THE CONVERSATION"
    : "WELCOME TO CONNECT";
  els.authTitle.textContent = signup ? "Create account" : "Sign in";
  els.authSubtitle.textContent = signup
    ? "Your next conversation is just a step away."
    : "Pick up where your conversations left off.";
  els.authSubmit.innerHTML = signup
    ? "Create account <span>→</span>"
    : "Sign in <span>→</span>";
  els.switchPrompt.textContent = signup
    ? "Already a member?"
    : "New to Connect?";
  els.switchAuth.textContent = signup ? "Sign in" : "Create an account";
  els.password.autocomplete = signup ? "new-password" : "current-password";
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  clearMessage(els.authMessage);
  const email = els.email.value.trim();
  const password = els.password.value;
  els.authSubmit.disabled = true;
  try {
    if (authMode === "signup") {
      const displayName = els.displayName.value.trim();
      const username = els.username.value.trim().toLowerCase();
      if (displayName.length < 2)
        throw new Error("Please enter a name with at least 2 characters.");
      if (!validUsername(username))
        throw new Error(
          "Username must be 3–24 characters: letters, numbers, or underscores.",
        );
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: displayName, username } },
      });
      if (error) throw error;
      if (data.session) {
        session = data.session;
        await enterApp();
      } else {
        showMessage(
          els.authMessage,
          "Account created. Check your email to confirm your address, then sign in.",
        );
      }
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw error;
      session = data.session;
      await enterApp();
    }
  } catch (error) {
    showMessage(
      els.authMessage,
      error.message || "Something went wrong. Please try again.",
      true,
    );
  } finally {
    els.authSubmit.disabled = false;
  }
}

async function loadMyProfile() {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", session.user.id)
    .maybeSingle();
  if (error) throw error;
  if (data) return data;
  const metadata = session.user.user_metadata || {};
  const fallback = {
    id: session.user.id,
    display_name:
      metadata.display_name ||
      session.user.email?.split("@")[0] ||
      "New member",
    username: metadata.username || `member_${session.user.id.slice(0, 8)}`,
  };
  const { data: created, error: insertError } = await supabase
    .from("profiles")
    .insert(fallback)
    .select()
    .single();
  if (insertError) throw insertError;
  return created;
}

async function enterApp() {
  myProfile = await loadMyProfile();
  els.authView.classList.add("hidden");
  els.chatView.classList.remove("hidden");
  renderMyProfile();
  await searchPeople("");
  startRealtime();
}

function renderMyProfile() {
  els.myDisplayName.textContent = myProfile.display_name;
  els.myUsername.textContent = `@${myProfile.username}`;
  setAvatar(els.myAvatar, myProfile);
  els.profileDisplayName.value = myProfile.display_name || "";
  els.profileUsername.value = myProfile.username || "";
  els.profileBio.value = myProfile.bio || "";
  els.profileAvatarUrl.value = myProfile.avatar_url || "";
  setAvatar(els.profileAvatarPreview, myProfile);
}

async function searchPeople(query) {
  const term = query.trim();
  let request = supabase
    .from("profiles")
    .select("id, username, display_name, bio, avatar_url")
    .neq("id", session.user.id)
    .order("display_name")
    .limit(40);
  if (term) {
    const safeTerm = term.replace(/[%,()]/g, " ").trim();
    if (!safeTerm) return renderPeople([]);
    const [byName, byUsername] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, username, display_name, bio, avatar_url")
        .neq("id", session.user.id)
        .ilike("display_name", `%${safeTerm}%`)
        .limit(30),
      supabase
        .from("profiles")
        .select("id, username, display_name, bio, avatar_url")
        .neq("id", session.user.id)
        .ilike("username", `%${safeTerm}%`)
        .limit(30),
    ]);
    const error = byName.error || byUsername.error;
    if (error) {
      showToast(error.message);
      return;
    }
    const merged = new Map();
    [...(byName.data || []), ...(byUsername.data || [])].forEach((person) =>
      merged.set(person.id, person),
    );
    people = [...merged.values()].sort((a, b) =>
      a.display_name.localeCompare(b.display_name),
    );
  } else {
    const { data, error } = await request;
    if (error) {
      showToast(error.message);
      return;
    }
    people = data || [];
  }
  renderPeople(people);
}

function renderPeople(list) {
  els.peopleList.innerHTML = "";
  if (!list.length) {
    const empty = document.createElement("div");
    empty.className = "empty-list";
    const icon = document.createElement("div");
    icon.className = "empty-icon";
    icon.textContent = "⌕";
    const text = document.createElement("span");
    text.textContent = els.peopleSearch.value.trim()
      ? "No members found. Try another name or username."
      : "No other members yet. Share Connect with someone to get started.";
    empty.append(icon, text);
    els.peopleList.appendChild(empty);
    return;
  }
  list.forEach((person) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `person-row${activePerson?.id === person.id ? " active" : ""}`;
    const avatar = document.createElement("div");
    avatar.className = "avatar";
    setAvatar(avatar, person);
    const copy = document.createElement("div");
    copy.className = "person-copy";
    const name = document.createElement("strong");
    name.textContent = person.display_name;
    const handle = document.createElement("span");
    handle.textContent = `@${person.username}${person.bio ? ` · ${person.bio}` : ""}`;
    const arrow = document.createElement("span");
    arrow.className = "person-arrow";
    arrow.textContent = "›";
    copy.append(name, handle);
    button.append(avatar, copy, arrow);
    button.addEventListener("click", () => openConversation(person));
    els.peopleList.appendChild(button);
  });
}

async function openConversation(person) {
  activePerson = person;
  renderPeople(people);
  els.welcomePanel.classList.add("hidden");
  els.messagesArea.classList.remove("hidden");
  els.messageForm.classList.remove("hidden");
  els.chatHeader.innerHTML = "";
  const user = document.createElement("div");
  user.className = "chat-user";
  const avatar = document.createElement("div");
  avatar.className = "avatar avatar-large";
  setAvatar(avatar, person);
  const copy = document.createElement("div");
  copy.className = "chat-user-copy";
  const name = document.createElement("strong");
  name.textContent = person.display_name;
  const handle = document.createElement("span");
  handle.textContent = `@${person.username}`;
  copy.append(name, handle);
  user.append(avatar, copy);
  els.chatHeader.appendChild(user);
  await loadMessages();
  els.messageInput.focus();
}

async function loadMessages() {
  if (!activePerson) return;
  const me = session.user.id;
  const other = activePerson.id;
  const filter = `and(sender_id.eq.${me},receiver_id.eq.${other}),and(sender_id.eq.${other},receiver_id.eq.${me})`;
  const { data, error } = await supabase
    .from("messages")
    .select("id, sender_id, receiver_id, content, created_at")
    .or(filter)
    .order("created_at", { ascending: true })
    .limit(300);
  if (error) {
    showToast(error.message);
    return;
  }
  currentMessages = data || [];
  renderMessages();
}

function renderMessages() {
  els.messagesArea.innerHTML = "";
  if (!currentMessages.length) {
    const empty = document.createElement("div");
    empty.className = "empty-chat";
    const strong = document.createElement("strong");
    strong.textContent = "Say hello 👋";
    const desc = document.createElement("span");
    desc.textContent = `This is the beginning of your conversation with ${activePerson.display_name}.`;
    empty.append(strong, desc);
    els.messagesArea.appendChild(empty);
    return;
  }
  let lastDay = "";
  currentMessages.forEach((message) => {
    const day = new Date(message.created_at).toDateString();
    if (day !== lastDay) {
      const divider = document.createElement("div");
      divider.className = "date-divider";
      divider.textContent = formatDay(message.created_at);
      els.messagesArea.appendChild(divider);
      lastDay = day;
    }
    const row = document.createElement("div");
    row.className = `message-row${message.sender_id === session.user.id ? " mine" : ""}`;
    const bubble = document.createElement("div");
    bubble.className = "message-bubble";
    bubble.textContent = message.content;
    const time = document.createElement("span");
    time.className = "message-time";
    time.textContent = formatTime(message.created_at);
    row.append(bubble, time);
    els.messagesArea.appendChild(row);
  });
  els.messagesArea.scrollTop = els.messagesArea.scrollHeight;
}

async function sendMessage(event) {
  event.preventDefault();
  const content = els.messageInput.value.trim();
  if (!content || !activePerson) return;
  els.messageInput.value = "";
  const { error } = await supabase.from("messages").insert({
    sender_id: session.user.id,
    receiver_id: activePerson.id,
    content,
  });
  if (error) {
    els.messageInput.value = content;
    showToast(error.message);
  } else await loadMessages();
}

function startRealtime() {
  if (messageChannel) supabase.removeChannel(messageChannel);
  messageChannel = supabase
    .channel(`messages-${session.user.id}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "messages" },
      (payload) => {
        const row = payload.new;
        if (
          activePerson &&
          ((row.sender_id === session.user.id &&
            row.receiver_id === activePerson.id) ||
            (row.sender_id === activePerson.id &&
              row.receiver_id === session.user.id))
        )
          loadMessages();
      },
    )
    .subscribe();
}

function openProfilePanel() {
  clearMessage(els.profileMessage);
  els.profilePanel.classList.remove("hidden");
}
function closeProfilePanel() {
  els.profilePanel.classList.add("hidden");
}

async function saveProfile(event) {
  event.preventDefault();
  clearMessage(els.profileMessage);
  const display_name = els.profileDisplayName.value.trim();
  const username = els.profileUsername.value.trim().toLowerCase();
  const bio = els.profileBio.value.trim();
  const avatar_url = els.profileAvatarUrl.value.trim() || null;
  if (display_name.length < 2)
    return showMessage(
      els.profileMessage,
      "Display name must be at least 2 characters.",
      true,
    );
  if (!validUsername(username))
    return showMessage(
      els.profileMessage,
      "Username must be 3–24 characters: letters, numbers, or underscores.",
      true,
    );
  if (avatar_url) {
    try {
      const parsed = new URL(avatar_url);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
    } catch {
      return showMessage(
        els.profileMessage,
        "Please enter a valid image URL beginning with https://",
        true,
      );
    }
  }
  const { data, error } = await supabase
    .from("profiles")
    .update({
      display_name,
      username,
      bio,
      avatar_url,
      updated_at: new Date().toISOString(),
    })
    .eq("id", session.user.id)
    .select()
    .single();
  if (error)
    return showMessage(
      els.profileMessage,
      error.message.includes("profiles_username_key")
        ? "That username is already taken."
        : error.message,
      true,
    );
  myProfile = data;
  renderMyProfile();
  closeProfilePanel();
  showToast("Your profile has been updated.");
}

async function signOut() {
  if (messageChannel) {
    await supabase.removeChannel(messageChannel);
    messageChannel = null;
  }
  await supabase.auth.signOut();
  session = null;
  myProfile = null;
  activePerson = null;
  people = [];
  currentMessages = [];
  els.chatView.classList.add("hidden");
  els.authView.classList.remove("hidden");
  els.authForm.reset();
  setAuthMode("signin");
  closeProfilePanel();
}

function init() {
  let validSupabaseUrl = false;
  try {
    const parsedUrl = new URL(SUPABASE_URL);
    validSupabaseUrl =
      parsedUrl.protocol === "https:" &&
      parsedUrl.hostname.endsWith(".supabase.co");
  } catch {
    validSupabaseUrl = false;
  }
  if (
    !validSupabaseUrl ||
    !SUPABASE_ANON_KEY ||
    SUPABASE_ANON_KEY.includes("YOUR_SUPABASE")
  ) {
    showMessage(
      els.authMessage,
      "Setup needed: add your Supabase Project URL and anon/public key in config.js, then refresh this page.",
      true,
    );
    els.authSubmit.disabled = true;
    return;
  }
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  els.authForm.addEventListener("submit", handleAuthSubmit);
  els.switchAuth.addEventListener("click", () =>
    setAuthMode(authMode === "signin" ? "signup" : "signin"),
  );
  els.editProfileBtn.addEventListener("click", openProfilePanel);
  els.profileChevron.addEventListener("click", openProfilePanel);
  els.closeProfileBtn.addEventListener("click", closeProfilePanel);
  els.profileForm.addEventListener("submit", saveProfile);
  els.signOutBtn.addEventListener("click", signOut);
  els.messageForm.addEventListener("submit", sendMessage);
  els.peopleSearch.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => searchPeople(els.peopleSearch.value), 250);
  });
  els.profileAvatarUrl.addEventListener("input", () => {
    setAvatar(els.profileAvatarPreview, {
      display_name: els.profileDisplayName.value,
      username: els.profileUsername.value,
      avatar_url: els.profileAvatarUrl.value,
    });
  });
  supabase.auth.onAuthStateChange(async (_event, newSession) => {
    session = newSession;
    if (newSession && els.chatView.classList.contains("hidden")) {
      try {
        await enterApp();
      } catch (error) {
        showToast(error.message || "Could not load your profile.");
      }
    }
  });
  supabase.auth.getSession().then(async ({ data, error }) => {
    if (error) return showToast(error.message);
    if (data.session) {
      session = data.session;
      try {
        await enterApp();
      } catch (profileError) {
        showToast(profileError.message || "Could not load your profile.");
      }
    }
  });
}

setAuthMode("signin");
init();

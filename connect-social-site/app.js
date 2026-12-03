import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const $ = (id) => document.getElementById(id);
const els = {
  authView: $("authView"),
  chatView: $("chatView"),
  sidebar: $("sidebar"),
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
  myProfileCard: $("myProfileCard"),
  profileChevron: $("profileChevron"),
  profilePanel: $("profilePanel"),
  closeProfileBtn: $("closeProfileBtn"),
  mobileMenuBtn: $("mobileMenuBtn"),
  closeMobileSidebarBtn: $("closeMobileSidebarBtn"),
  mobileSidebarBackdrop: $("mobileSidebarBackdrop"),
  profileForm: $("profileForm"),
  profileDisplayName: $("profileDisplayName"),
  profileUsername: $("profileUsername"),
  profileBio: $("profileBio"),
  profileAvatarFile: $("profileAvatarFile"),
  profileAvatarPreview: $("profileAvatarPreview"),
  profilePhotoButton: $("profilePhotoButton"),
  removeProfilePhotoBtn: $("removeProfilePhotoBtn"),
  profileMessage: $("profileMessage"),
  worldChatBtn: $("worldChatBtn"),
  chatsTab: $("chatsTab"),
  latestGroupsTab: $("latestGroupsTab"),
  peopleSearchWrap: $("peopleSearchWrap"),
  peopleSearch: $("peopleSearch"),
  peopleList: $("peopleList"),
  onlineCount: $("onlineCount"),
  onlineList: $("onlineList"),
  createGroupBtn: $("createGroupBtn"),
  groupPanel: $("groupPanel"),
  closeGroupBtn: $("closeGroupBtn"),
  groupForm: $("groupForm"),
  groupName: $("groupName"),
  groupMessage: $("groupMessage"),
  createGroupSubmit: $("createGroupSubmit"),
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
let activeConversationId = null;
let activeGroup = null;
let activeWorldChat = false;
let activeSidebarTab = "chats";
let people = [];
let groupChats = [];
let latestGroups = [];
let messageChannel = null;
let authMode = "signin";
let searchTimer = null;
let toastTimer = null;
let selectedProfileAvatar = null;
let profileAvatarPreviewUrl = null;
let removeProfileAvatar = false;
let presenceChannel = null;
let onlineUsers = [];
const GROUP_LIFETIME_MS = 24 * 60 * 60 * 1000;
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
function isGroupWithin24Hours(group) {
  if (!group?.created_at) return false;
  const expiresAt = new Date(group.created_at).getTime() + GROUP_LIFETIME_MS;
  return Number.isFinite(expiresAt) && expiresAt > Date.now();
}
function formatGroupExpiry(createdAt) {
  const expiresAt = new Date(createdAt).getTime() + GROUP_LIFETIME_MS;
  const remainingMs = expiresAt - Date.now();
  if (remainingMs <= 0) return "Expired";
  const hours = Math.ceil(remainingMs / (60 * 60 * 1000));
  return `Expires in ${hours}h`;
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
  els.mobileMenuBtn.classList.remove("hidden");
  renderMyProfile();
  await searchPeople("");
  await loadGroupChats();
  startRealtime();
  startPresence();
}

function renderMyProfile() {
  els.myDisplayName.textContent = myProfile.display_name;
  els.myUsername.textContent = `@${myProfile.username}`;
  setAvatar(els.myAvatar, myProfile);
  els.profileDisplayName.value = myProfile.display_name || "";
  els.profileUsername.value = myProfile.username || "";
  els.profileBio.value = myProfile.bio || "";
  els.profileAvatarFile.value = "";
  selectedProfileAvatar = null;
  removeProfileAvatar = false;
  setAvatar(els.profileAvatarPreview, myProfile);
  els.removeProfilePhotoBtn.classList.toggle("hidden", !myProfile?.avatar_url);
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

async function loadGroupChats() {
  const { data, error } = await supabase
    .from("chat_group_members")
    .select("chat_groups!inner(id, name, created_by, created_at)")
    .eq("user_id", session.user.id);
  if (error) {
    showToast(error.message);
    return;
  }
  groupChats = (data || [])
    .map((membership) => membership.chat_groups)
    .filter(Boolean)
    .filter(isGroupWithin24Hours)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  renderPeople(people);
}

async function loadLatestGroups() {
  const cutoff = new Date(Date.now() - GROUP_LIFETIME_MS).toISOString();
  const { data, error } = await supabase
    .from("chat_groups")
    .select("id, name, created_by, created_at")
    .gte("created_at", cutoff)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    showToast(error.message);
    return;
  }
  latestGroups = (data || []).filter(isGroupWithin24Hours);
  renderPeople(people);
}

function renderPeople(list) {
  els.worldChatBtn.classList.toggle("active", activeWorldChat);
  const showLatestGroups = activeSidebarTab === "latest";
  els.chatsTab.classList.toggle("active", !showLatestGroups);
  els.latestGroupsTab.classList.toggle("active", showLatestGroups);
  els.chatsTab.setAttribute("aria-pressed", String(!showLatestGroups));
  els.latestGroupsTab.setAttribute("aria-pressed", String(showLatestGroups));
  els.peopleSearchWrap.classList.toggle("hidden", showLatestGroups);
  els.peopleList.innerHTML = "";
  if (showLatestGroups) {
    if (!latestGroups.length) {
      const empty = document.createElement("div");
      empty.className = "empty-list";
      empty.textContent = "No active groups. Groups expire after 24 hours.";
      els.peopleList.appendChild(empty);
      return;
    }
    latestGroups.forEach((group) => {
      const row = document.createElement("div");
      row.className = "person-row latest-group-row";
      const avatar = document.createElement("div");
      avatar.className = "avatar";
      setAvatar(avatar, { display_name: group.name });
      const copy = document.createElement("div");
      copy.className = "person-copy";
      const name = document.createElement("strong");
      name.textContent = group.name;
      const subtitle = document.createElement("span");
      subtitle.textContent = formatGroupExpiry(group.created_at);
      const action = document.createElement("button");
      action.type = "button";
      const isMember = groupChats.some((item) => item.id === group.id);
      action.className = "text-button join-group-button";
      action.textContent = isMember ? "Open" : "Join";
      action.addEventListener("click", () =>
        isMember ? openGroupConversation(group) : joinGroup(group, action),
      );
      copy.append(name, subtitle);
      row.append(avatar, copy, action);
      els.peopleList.appendChild(row);
    });
    return;
  }
  if (groupChats.length) {
    const heading = document.createElement("div");
    heading.className = "list-subheading";
    heading.textContent = "GROUP CHATS";
    els.peopleList.appendChild(heading);
    groupChats.forEach((group) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `person-row${activeGroup?.id === group.id ? " active" : ""}`;
      const avatar = document.createElement("div");
      avatar.className = "avatar";
      setAvatar(avatar, { display_name: group.name });
      const copy = document.createElement("div");
      copy.className = "person-copy";
      const name = document.createElement("strong");
      name.textContent = group.name;
      const subtitle = document.createElement("span");
      subtitle.textContent = "Group conversation";
      const arrow = document.createElement("span");
      arrow.className = "person-arrow";
      arrow.textContent = "›";
      copy.append(name, subtitle);
      button.append(avatar, copy, arrow);
      button.addEventListener("click", () => openGroupConversation(group));
      els.peopleList.appendChild(button);
    });
  }
  if (list.length) {
    const heading = document.createElement("div");
    heading.className = "list-subheading";
    heading.textContent = "PEOPLE";
    els.peopleList.appendChild(heading);
  } else if (groupChats.length && els.peopleSearch.value.trim()) {
    const empty = document.createElement("div");
    empty.className = "group-member-empty";
    empty.textContent = "No members found.";
    els.peopleList.appendChild(empty);
  } else if (!groupChats.length) {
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
  }
  list.forEach((person) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `person-row${activePerson?.id === person.id && !activeGroup ? " active" : ""}`;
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
  closeMobileSidebar();
  activePerson = person;
  activeConversationId = null;
  activeGroup = null;
  activeWorldChat = false;
  currentMessages = [];
  renderPeople(people);
  els.welcomePanel.classList.add("hidden");
  els.messagesArea.classList.remove("hidden");
  els.messageForm.classList.add("hidden");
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
  const { data: conversationId, error } = await supabase.rpc(
    "get_or_create_private_conversation",
    { p_other_user_id: person.id },
  );
  if (error) {
    showToast(error.message || "Could not open this conversation.");
    if (activePerson?.id === person.id) {
      activePerson = null;
      renderPeople(people);
      els.messagesArea.classList.add("hidden");
      els.welcomePanel.classList.remove("hidden");
    }
    return;
  }
  if (!conversationId) {
    showToast("Could not create a private conversation.");
    return;
  }
  if (activePerson?.id !== person.id || activeGroup || activeWorldChat) return;
  activeConversationId = conversationId;
  els.messageForm.classList.remove("hidden");
  await loadMessages();
  els.messageInput.focus();
}

async function openGroupConversation(group) {
  if (!isGroupWithin24Hours(group)) {
    showToast("This group expired 24 hours after it was created.");
    await loadLatestGroups();
    return;
  }
  closeMobileSidebar();
  activeGroup = group;
  activeConversationId = null;
  activePerson = null;
  activeWorldChat = false;
  currentMessages = [];
  renderPeople(people);
  els.welcomePanel.classList.add("hidden");
  els.messagesArea.classList.remove("hidden");
  els.messageForm.classList.remove("hidden");
  els.chatHeader.innerHTML = "";
  const user = document.createElement("div");
  user.className = "chat-user";
  const avatar = document.createElement("div");
  avatar.className = "avatar avatar-large";
  setAvatar(avatar, { display_name: group.name });
  const copy = document.createElement("div");
  copy.className = "chat-user-copy";
  const name = document.createElement("strong");
  name.textContent = group.name;
  const subtitle = document.createElement("span");
  subtitle.textContent = "Group conversation";
  copy.append(name, subtitle);
  user.append(avatar, copy);
  els.chatHeader.appendChild(user);
  await loadMessages();
  els.messageInput.focus();
}

async function joinGroup(group, button) {
  if (!isGroupWithin24Hours(group)) {
    showToast("This group expired 24 hours after it was created.");
    await loadLatestGroups();
    return;
  }
  button.disabled = true;
  button.textContent = "Joining...";
  try {
    const { error } = await supabase.rpc("join_chat_group", {
      p_group_id: group.id,
    });
    if (error) throw error;
    await loadGroupChats();
    if (!groupChats.some((item) => item.id === group.id)) {
      throw new Error("You joined the group but it could not be loaded.");
    }
    await openGroupConversation(group);
    showToast(`Joined ${group.name}.`);
  } catch (error) {
    showToast(error.message || "Could not join the group.");
    button.disabled = false;
    button.textContent = "Join";
  }
}

async function openWorldChat() {
  closeMobileSidebar();
  activeWorldChat = true;
  activePerson = null;
  activeConversationId = null;
  activeGroup = null;
  currentMessages = [];
  renderPeople(people);
  els.welcomePanel.classList.add("hidden");
  els.messagesArea.classList.remove("hidden");
  els.messageForm.classList.remove("hidden");
  els.chatHeader.innerHTML = "";
  const user = document.createElement("div");
  user.className = "chat-user";
  const avatar = document.createElement("div");
  avatar.className = "avatar avatar-large world-chat-avatar";
  avatar.textContent = "◎";
  const copy = document.createElement("div");
  copy.className = "chat-user-copy";
  const name = document.createElement("strong");
  name.textContent = "World Chat";
  const subtitle = document.createElement("span");
  subtitle.textContent = "Messages are visible to all signed-in members";
  copy.append(name, subtitle);
  user.append(avatar, copy);
  els.chatHeader.appendChild(user);
  await loadMessages();
  els.messageInput.focus();
}

async function loadMessages() {
  if (!activePerson && !activeGroup && !activeWorldChat) return;
  if (activeWorldChat) {
    const { data, error } = await supabase
      .from("world_messages")
      .select("id, sender_id, content, created_at")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(300);
    if (error) {
      showToast(error.message);
      return;
    }
    const messages = (data || []).reverse();
    const senderIds = [
      ...new Set(messages.map((message) => message.sender_id)),
    ];
    let senderNames = new Map();
    if (senderIds.length) {
      const { data: profiles, error: profileError } = await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", senderIds);
      if (profileError) {
        showToast(profileError.message);
        return;
      }
      if (!activeWorldChat) return;
      senderNames = new Map(
        (profiles || []).map((profile) => [profile.id, profile.display_name]),
      );
    }
    if (!activeWorldChat) return;
    currentMessages = messages.map((message) => ({
      ...message,
      sender_name:
        message.sender_id === session.user.id
          ? "You"
          : senderNames.get(message.sender_id) || "Member",
    }));
    renderMessages();
    return;
  }
  if (activeGroup) {
    const groupId = activeGroup.id;
    const { data, error } = await supabase
      .from("chat_group_messages")
      .select("id, group_id, sender_id, content, created_at")
      .eq("group_id", groupId)
      .order("created_at", { ascending: true })
      .limit(300);
    if (error) {
      showToast(error.message);
      return;
    }
    const senderIds = [
      ...new Set((data || []).map((message) => message.sender_id)),
    ];
    let senderNames = new Map();
    if (senderIds.length) {
      const { data: profiles, error: profileError } = await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", senderIds);
      if (profileError) {
        showToast(profileError.message);
        return;
      }
      if (activeGroup?.id !== groupId) return;
      senderNames = new Map(
        (profiles || []).map((profile) => [profile.id, profile.display_name]),
      );
    }
    if (activeGroup?.id !== groupId) return;
    currentMessages = (data || []).map((message) => ({
      ...message,
      sender_name:
        message.sender_id === session.user.id
          ? "You"
          : senderNames.get(message.sender_id) || "Member",
    }));
    renderMessages();
    return;
  }
  const other = activePerson.id;
  const conversationId = activeConversationId;
  if (!conversationId) return;
  const { data, error } = await supabase
    .from("messages")
    .select("id, conversation_id, sender_id, receiver_id, content, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(300);
  if (error) {
    showToast(error.message);
    return;
  }
  if (
    activePerson?.id !== other ||
    activeConversationId !== conversationId ||
    activeGroup
  )
    return;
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
    desc.textContent = activeGroup
      ? `This is the beginning of the ${activeGroup.name} group chat.`
      : activeWorldChat
        ? "Start the conversation. Everyone signed in can read and reply."
        : `This is the beginning of your conversation with ${activePerson.display_name}.`;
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
    if (activeGroup || activeWorldChat) {
      const author = document.createElement("span");
      author.className = "message-author";
      author.textContent = message.sender_name;
      row.appendChild(author);
    }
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
  if (activeGroup && !isGroupWithin24Hours(activeGroup)) {
    showToast("This group expired 24 hours after it was created.");
    activeGroup = null;
    els.messageForm.classList.add("hidden");
    els.messagesArea.classList.add("hidden");
    els.welcomePanel.classList.remove("hidden");
    await loadLatestGroups();
    await loadGroupChats();
    return;
  }
  const groupId = activeGroup?.id;
  const recipientId = activePerson?.id;
  const isWorldChat = activeWorldChat;
  if (!content) return;
  if (!isWorldChat && !groupId && !activeConversationId) {
    showToast("Wait for the private conversation to finish opening.");
    return;
  }
  if (!isWorldChat && !groupId && !recipientId) return;
  els.messageInput.value = "";
  let request;
  if (isWorldChat) {
    request = supabase.from("world_messages").insert({
      sender_id: session.user.id,
      content,
    });
  } else if (groupId) {
    request = supabase.from("chat_group_messages").insert({
      group_id: groupId,
      sender_id: session.user.id,
      content,
    });
  } else {
    request = supabase.from("messages").insert({
      conversation_id: activeConversationId,
      sender_id: session.user.id,
      receiver_id: recipientId,
      content,
    });
  }
  const { error } = await request;
  if (error) {
    if (
      (isWorldChat && activeWorldChat) ||
      (groupId && activeGroup?.id === groupId) ||
      (recipientId && activePerson?.id === recipientId)
    ) {
      els.messageInput.value = content;
    }
    showToast(error.message);
  } else if (
    (isWorldChat && activeWorldChat) ||
    (groupId && activeGroup?.id === groupId) ||
    (recipientId && activePerson?.id === recipientId)
  ) {
    await loadMessages();
  }
}

function renderOnlineUsers() {
  const users = new Map();
  onlineUsers.forEach((user) => {
    if (user?.user_id) users.set(user.user_id, user);
  });
  const list = Array.from(users.values()).sort((a, b) =>
    (a.display_name || "").localeCompare(b.display_name || ""),
  );
  els.onlineCount.textContent = String(list.length);
  els.onlineList.innerHTML = "";
  if (!list.length) {
    const empty = document.createElement("span");
    empty.className = "online-empty";
    empty.textContent = "No users online";
    els.onlineList.appendChild(empty);
    return;
  }
  list.forEach((user) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "online-user";
    const avatar = document.createElement("div");
    avatar.className = "avatar online-avatar";
    setAvatar(avatar, user);
    const copy = document.createElement("span");
    copy.className = "online-user-copy";
    const name = document.createElement("strong");
    name.textContent = user.display_name || user.username || "Member";
    const handle = document.createElement("span");
    handle.textContent = `@${user.username || "member"}`;
    copy.append(name, handle);
    const dot = document.createElement("span");
    dot.className = "online-dot";
    row.append(avatar, copy, dot);
    row.addEventListener("click", () => {
      const person = people.find((item) => item.id === user.user_id);
      if (person) openConversation(person);
    });
    els.onlineList.appendChild(row);
  });
}

function startPresence() {
  if (presenceChannel) supabase.removeChannel(presenceChannel);
  presenceChannel = supabase.channel("connect-online-users");
  presenceChannel
    .on("presence", { event: "sync" }, () => {
      const state = presenceChannel.presenceState();
      onlineUsers = Object.values(state).flat();
      renderOnlineUsers();
    })
    .on("presence", { event: "join" }, () => {
      onlineUsers = Object.values(presenceChannel.presenceState()).flat();
      renderOnlineUsers();
    })
    .on("presence", { event: "leave" }, () => {
      onlineUsers = Object.values(presenceChannel.presenceState()).flat();
      renderOnlineUsers();
    })
    .subscribe(async (status) => {
      if (status !== "SUBSCRIBED") return;
      await presenceChannel.track({
        user_id: session.user.id,
        display_name: myProfile?.display_name || "",
        username: myProfile?.username || "",
        avatar_url: myProfile?.avatar_url || null,
      });
    });
}

function startRealtime() {
  if (messageChannel) supabase.removeChannel(messageChannel);
  messageChannel = supabase
    .channel(`messages-${session.user.id}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "messages" },
      (payload) => {
        if (activeConversationId === payload.new.conversation_id) loadMessages();
      },
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "chat_group_messages" },
      (payload) => {
        if (activeGroup?.id === payload.new.group_id) loadMessages();
      },
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "world_messages" },
      () => {
        if (activeWorldChat) loadMessages();
      },
    )
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "chat_group_members",
        filter: `user_id=eq.${session.user.id}`,
      },
      () => loadGroupChats(),
    )
    .subscribe();
}

function openGroupPanel() {
  closeMobileSidebar();
  closeProfilePanel();
  clearMessage(els.groupMessage);
  els.groupForm.reset();
  els.groupPanel.classList.remove("hidden");
  els.groupName.focus();
}

function closeGroupPanel() {
  els.groupPanel.classList.add("hidden");
}

async function createGroup(event) {
  event.preventDefault();
  clearMessage(els.groupMessage);
  const name = els.groupName.value.trim();
  if (name.length < 2 || name.length > 60) {
    showMessage(els.groupMessage, "Group name must be 2–60 characters.", true);
    return;
  }
  els.createGroupSubmit.disabled = true;
  try {
    const { data: groupId, error } = await supabase.rpc("create_chat_group", {
      p_name: name,
    });
    if (error) throw error;
    await loadGroupChats();
    const group = groupChats.find((item) => item.id === groupId);
    if (!group) throw new Error("Group was created but could not be loaded.");
    closeGroupPanel();
    await openGroupConversation(group);
    showToast("Group created.");
  } catch (error) {
    showMessage(
      els.groupMessage,
      error.message || "Could not create the group.",
      true,
    );
  } finally {
    els.createGroupSubmit.disabled = false;
  }
}

function openProfilePanel() {
  closeMobileSidebar();
  closeGroupPanel();
  clearMessage(els.profileMessage);
  els.profileAvatarFile.value = "";
  selectedProfileAvatar = null;
  removeProfileAvatar = false;
  els.removeProfilePhotoBtn.classList.toggle("hidden", !myProfile?.avatar_url);
  els.profilePanel.classList.remove("hidden");
}
function closeProfilePanel() {
  els.profilePanel.classList.add("hidden");
}

function openMobileSidebar() {
  els.sidebar.classList.add("mobile-sidebar-open");
  els.mobileSidebarBackdrop.classList.remove("hidden");
  els.mobileMenuBtn.setAttribute("aria-expanded", "true");
}

function closeMobileSidebar() {
  els.sidebar.classList.remove("mobile-sidebar-open");
  els.mobileSidebarBackdrop.classList.add("hidden");
  els.mobileMenuBtn.setAttribute("aria-expanded", "false");
}

async function saveProfile(event) {
  event.preventDefault();
  clearMessage(els.profileMessage);
  const display_name = els.profileDisplayName.value.trim();
  const username = els.profileUsername.value.trim().toLowerCase();
  const bio = els.profileBio.value.trim();
  let avatar_url = removeProfileAvatar ? null : myProfile?.avatar_url || null;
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
  if (selectedProfileAvatar) {
    if (!selectedProfileAvatar.type.startsWith("image/"))
      return showMessage(
        els.profileMessage,
        "Please choose a valid image file.",
        true,
      );
    if (selectedProfileAvatar.size > 5 * 1024 * 1024)
      return showMessage(
        els.profileMessage,
        "Profile photo must be 5 MB or smaller.",
        true,
      );
    try {
      const extension = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "image/gif": "gif",
      }[selectedProfileAvatar.type];
      if (!extension) throw new Error("Unsupported image type.");
      const path = `${session.user.id}/avatar.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, selectedProfileAvatar, {
          cacheControl: "3600",
          upsert: true,
        });
      if (uploadError) throw uploadError;
      const { data: publicUrl } = supabase.storage
        .from("avatars")
        .getPublicUrl(path);
      avatar_url = publicUrl.publicUrl;
    } catch (error) {
      return showMessage(
        els.profileMessage,
        error.message || "Could not upload the profile photo.",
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
  if (presenceChannel) {
    presenceChannel.track({
      user_id: session.user.id,
      display_name: myProfile.display_name,
      username: myProfile.username,
      avatar_url: myProfile.avatar_url || null,
    });
  }
  closeProfilePanel();
  showToast("Your profile has been updated.");
}

async function signOut() {
  if (messageChannel) {
    await supabase.removeChannel(messageChannel);
    messageChannel = null;
  }
  if (presenceChannel) {
    await supabase.removeChannel(presenceChannel);
    presenceChannel = null;
  }
  await supabase.auth.signOut();
  session = null;
  myProfile = null;
  activePerson = null;
  activeConversationId = null;
  activeGroup = null;
  activeWorldChat = false;
  activeSidebarTab = "chats";
  people = [];
  groupChats = [];
  latestGroups = [];
  currentMessages = [];
  els.chatView.classList.add("hidden");
  els.mobileMenuBtn.classList.add("hidden");
  closeMobileSidebar();
  els.authView.classList.remove("hidden");
  els.authForm.reset();
  setAuthMode("signin");
  closeProfilePanel();
  closeGroupPanel();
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
  els.profileChevron.addEventListener("click", openProfilePanel);
  els.closeProfileBtn.addEventListener("click", closeProfilePanel);
  els.profileForm.addEventListener("submit", saveProfile);
  els.myProfileCard.addEventListener("click", openProfilePanel);
  els.myProfileCard.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openProfilePanel();
    }
  });
  els.mobileMenuBtn.addEventListener("click", openMobileSidebar);
  els.closeMobileSidebarBtn.addEventListener("click", closeMobileSidebar);
  els.mobileSidebarBackdrop.addEventListener("click", closeMobileSidebar);
  els.peopleList.addEventListener("click", () => {
    if (window.matchMedia("(max-width: 600px)").matches) {
      closeMobileSidebar();
    }
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeMobileSidebar();
      closeProfilePanel();
      closeGroupPanel();
    }
  });
  els.worldChatBtn.addEventListener("click", openWorldChat);
  els.chatsTab.addEventListener("click", () => {
    activeSidebarTab = "chats";
    renderPeople(people);
  });
  els.latestGroupsTab.addEventListener("click", async () => {
    activeSidebarTab = "latest";
    await loadLatestGroups();
  });
  els.createGroupBtn.addEventListener("click", openGroupPanel);
  els.closeGroupBtn.addEventListener("click", closeGroupPanel);
  els.groupForm.addEventListener("submit", createGroup);
  els.signOutBtn.addEventListener("click", signOut);
  els.messageForm.addEventListener("submit", sendMessage);
  els.peopleSearch.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => searchPeople(els.peopleSearch.value), 250);
  });
  els.profileAvatarFile.addEventListener("change", () => {
    selectedProfileAvatar = els.profileAvatarFile.files?.[0] || null;
    if (!selectedProfileAvatar) {
      setAvatar(els.profileAvatarPreview, myProfile);
      return;
    }
    removeProfileAvatar = false;
    els.removeProfilePhotoBtn.classList.remove("hidden");
    if (profileAvatarPreviewUrl) URL.revokeObjectURL(profileAvatarPreviewUrl);
    profileAvatarPreviewUrl = URL.createObjectURL(selectedProfileAvatar);
    setAvatar(els.profileAvatarPreview, {
      display_name: els.profileDisplayName.value,
      username: els.profileUsername.value,
      avatar_url: profileAvatarPreviewUrl,
    });
  });
  els.profilePhotoButton.addEventListener("click", () => {
    els.profileAvatarFile.click();
  });
  els.removeProfilePhotoBtn.addEventListener("click", () => {
    removeProfileAvatar = true;
    selectedProfileAvatar = null;
    els.profileAvatarFile.value = "";
    if (profileAvatarPreviewUrl) {
      URL.revokeObjectURL(profileAvatarPreviewUrl);
      profileAvatarPreviewUrl = null;
    }
    setAvatar(els.profileAvatarPreview, {
      display_name: els.profileDisplayName.value,
      username: els.profileUsername.value,
    });
    els.removeProfilePhotoBtn.classList.add("hidden");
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
setInterval(() => {
  if (!session) return;
  latestGroups = latestGroups.filter(isGroupWithin24Hours);
  groupChats = groupChats.filter(isGroupWithin24Hours);
  renderPeople(people);
  if (activeGroup && !isGroupWithin24Hours(activeGroup)) {
    activeGroup = null;
    els.messageForm.classList.add("hidden");
    els.messagesArea.classList.add("hidden");
    els.welcomePanel.classList.remove("hidden");
  }
}, 60 * 1000);

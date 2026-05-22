const API_URL = "http://localhost:5000/api";

let state = {
  token: null,
  currentUser: null,
  groups: [],
  selectedGroupId: null,
  currentGroup: null
};

let confirmActionCallback = null;

function getToken() {
  return localStorage.getItem("splitnow_token");
}

function setToken(token) {
  localStorage.setItem("splitnow_token", token);
  state.token = token;
}

function clearAuth() {
  localStorage.removeItem("splitnow_token");
  localStorage.removeItem("splitnow_user");
  state.token = null;
  state.currentUser = null;
  state.currentGroup = null;
  state.selectedGroupId = null;
}

function getCurrentUser() {
  const user = localStorage.getItem("splitnow_user");
  return user ? JSON.parse(user) : null;
}

function setCurrentUser(user) {
  localStorage.setItem("splitnow_user", JSON.stringify(user));
  state.currentUser = user;
}

async function apiCall(method, endpoint, data = null) {
  const options = {
    method,
    headers: {
      "Content-Type": "application/json"
    }
  };

  if (getToken()) {
    options.headers["Authorization"] = `Bearer ${getToken()}`;
  }

  if (data) {
    options.body = JSON.stringify(data);
  }

  const response = await fetch(`${API_URL}${endpoint}`, options);
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || "Server error");
  }

  return result;
}

function hideAllModals() {
  document.querySelectorAll(".modal").forEach((modal) => {
    modal.classList.add("hidden");
    modal.classList.remove("active");
  });
}

function showModal(id) {
  hideAllModals();
  const modal = document.getElementById(id);
  if (modal) {
    modal.classList.remove("hidden");
    modal.classList.add("active");
  }
}

function hideModal(id) {
  const modal = document.getElementById(id);
  if (modal) {
    modal.classList.add("hidden");
    modal.classList.remove("active");
  }
}

function showConfirmDialog(title, message, confirmText, onConfirm) {
  const titleEl = document.getElementById("confirmTitle");
  const messageEl = document.getElementById("confirmMessage");
  const confirmBtn = document.getElementById("confirmActionBtn");

  titleEl.textContent = title;
  messageEl.textContent = message;
  confirmBtn.textContent = confirmText || "Confirm";

  confirmActionCallback = onConfirm;
  showModal("confirmModal");
}

function hideConfirmDialog() {
  hideModal("confirmModal");
  if (state.currentGroup) {
    showModal("groupDetailModal");
  }
}

function showLogin() {
  hideAllModals();
  document.getElementById("dashboard").classList.add("hidden");
  showModal("loginModal");
}

function showRegister() {
  hideAllModals();
  document.getElementById("dashboard").classList.add("hidden");
  showModal("registerModal");
}

function showDashboard() {
  const user = getCurrentUser();
  if (!user) {
    showLogin();
    return;
  }

  hideAllModals();
  document.getElementById("dashboard").classList.remove("hidden");
  document.getElementById("userName").textContent = user.name;
  loadGroups();
}

function handleRegister(event) {
  event.preventDefault();
  const name = document.getElementById("regName").value.trim();
  const email = document.getElementById("regEmail").value.trim().toLowerCase();
  const mobile = document.getElementById("regMobile").value.trim();
  const password = document.getElementById("regPassword").value;
  const errorText = document.getElementById("registerError");
  errorText.textContent = "";

  if (!name || !email || !password) {
    errorText.textContent = "Please fill all required fields.";
    return;
  }

  // Validate name - no digits allowed
  if (/\d/.test(name)) {
    errorText.textContent = "Name cannot contain numbers.";
    return;
  }

  // Validate email format
  const emailRegex = /^[^\s@]+@[^\s@]+\.(com|co|in|edu|org|net|io|gov|biz|info|uk|au|us|ca|de|fr|jp|cn|ru|br|mx|in|co\.in|edu\.in|ac\.in)$/i;
  if (!emailRegex.test(email)) {
    errorText.textContent = "Please enter a valid email address (e.g., user@example.com, user@example.co.in).";
    return;
  }

  apiCall("POST", "/register", { name, email, mobile, password })
    .then((response) => {
      setToken(response.token);
      setCurrentUser(response.user);
      document.getElementById("registerForm").reset();
      showDashboard();
    })
    .catch((error) => {
      errorText.textContent = error.message;
    });
}

function handleLogin(event) {
  event.preventDefault();
  const email = document.getElementById("loginEmail").value.trim().toLowerCase();
  const password = document.getElementById("loginPassword").value;
  const errorText = document.getElementById("loginError");
  errorText.textContent = "";

  if (!email || !password) {
    errorText.textContent = "Enter both email and password.";
    return;
  }

  apiCall("POST", "/login", { email, password })
    .then((response) => {
      setToken(response.token);
      setCurrentUser(response.user);
      document.getElementById("loginForm").reset();
      showDashboard();
    })
    .catch((error) => {
      errorText.textContent = error.message;
    });
}

function getGroupDetails(groupId) {
  return apiCall("GET", `/groups/${groupId}`);
}

function renderDashboardSummary(groupDetails) {
  const user = getCurrentUser();
  const summaryItems = groupDetails.map((group) => {
    const balanceMap = {};
    group.members.forEach((member) => {
      balanceMap[member.id] = { name: member.name, balance: 0 };
    });

    (group.expenses || []).forEach((expense) => {
      const amount = Number(expense.amount);
      const share = amount / group.members.length;
      const payer = expense.paid_by;

      if (balanceMap[payer]) {
        balanceMap[payer].balance += amount;
      }

      group.members.forEach((member) => {
        balanceMap[member.id].balance -= share;
      });
    });

    return {
      groupName: group.name,
      net: balanceMap[user.id]?.balance || 0
    };
  });

  const total = summaryItems.reduce((sum, item) => sum + item.net, 0);
  const totalBalanceEl = document.getElementById("totalBalance");
  const sign = total >= 0 ? "+" : "-";
  totalBalanceEl.textContent = `${sign}₹${Math.abs(total).toFixed(2)}`;
  totalBalanceEl.className = `balance-amount ${total >= 0 ? "positive" : "negative"}`;

  const breakdownEl = document.getElementById("balanceBreakdown");
  breakdownEl.innerHTML = summaryItems
    .map(
      (item) =>
        `<div class="breakdown-item ${item.net >= 0 ? "positive" : "negative"}">${item.groupName}: ${item.net >= 0 ? "+" : "-"}₹${Math.abs(item.net).toFixed(2)}</div>`
    )
    .join("");

  const settlementsEl = document.getElementById("settlementsList");
  settlementsEl.innerHTML = "";

  if (summaryItems.length === 0) {
    settlementsEl.innerHTML = "<li>No groups yet.</li>";
    return;
  }

  summaryItems.forEach((item) => {
    const li = document.createElement("li");
    li.className = item.net >= 0 ? "positive" : "negative";
    li.textContent = `${item.groupName}: ${item.net >= 0 ? "+" : "-"}₹${Math.abs(item.net).toFixed(2)}`;
    settlementsEl.appendChild(li);
  });
}

function loadGroups() {
  apiCall("GET", "/groups")
    .then((groups) => {
      state.groups = groups;
      renderGroups();
      const user = getCurrentUser();
      if (!user || groups.length === 0) {
        renderDashboardSummary([]);
        return;
      }
      return Promise.all(groups.map((group) => getGroupDetails(group.id)));
    })
    .then((details) => {
      if (details) {
        renderDashboardSummary(details);
      }
    })
    .catch((error) => {
      console.error("Failed to load groups:", error);
      if (error.message === "No token provided" || error.message === "Invalid token") {
        clearAuth();
        showLogin();
      }
    });
}

function renderGroups() {
  const groupsList = document.getElementById("groupsList");
  groupsList.innerHTML = "";

  if (!state.groups || state.groups.length === 0) {
    groupsList.innerHTML = "<p style='color: #999;'>No groups yet. Create one to get started!</p>";
    return;
  }

  state.groups.forEach((group) => {
    const groupCard = document.createElement("div");
    groupCard.className = "group-card";
    groupCard.innerHTML = `
      <h4>${group.name}</h4>
      <p>${group.description || "No description"}</p>
      <div style="display: flex; gap: 10px; flex-wrap: wrap;">
        <button class="btn btn-primary" type="button" data-groupid="${group.id}">View Details</button>
        <button class="btn btn-secondary" type="button" data-addmember-groupid="${group.id}">Add Member</button>
      </div>
    `;

    groupCard.querySelector("[data-groupid]").addEventListener("click", () => openGroup(group.id));
    groupCard.querySelector("[data-addmember-groupid]").addEventListener("click", () => addMemberToGroup(group.id));
    groupsList.appendChild(groupCard);
  });
}

function handleCreateGroup(event) {
  event.preventDefault();
  const name = document.getElementById("groupName").value.trim();
  const description = document.getElementById("groupDesc").value.trim();

  if (!name) {
    alert("Group name is required!");
    return;
  }

  apiCall("POST", "/groups", { name, description, members: [] })
    .then((newGroup) => {
      state.groups.push(newGroup);
      renderGroups();
      document.getElementById("groupForm").reset();
      hideModal("createGroupModal");
    })
    .catch((error) => {
      alert("Failed to create group: " + error.message);
    });
}

function openGroup(groupId) {
  apiCall("GET", `/groups/${groupId}`)
    .then((group) => {
      state.currentGroup = group;
      state.selectedGroupId = group.id;
      renderCurrentGroup();
      showModal("groupDetailModal");
    })
    .catch((error) => {
      alert("Unable to load group details: " + error.message);
    });
}

function renderCurrentGroup() {
  const group = state.currentGroup;
  if (!group) return;

  document.getElementById("groupTitle").textContent = group.name;
  document.getElementById("groupDescription").textContent = group.description || "No description provided.";
  renderGroupMembers(group.members);
  renderGroupExpenses(group.expenses || []);
  renderGroupBalances(group);
  renderGroupSettlements(group);
  populatePaidBy(group.members);
  document.getElementById("expenseGroupId").value = group.id;
  document.getElementById("expenseError").textContent = "";
}

function renderGroupMembers(members) {
  const membersList = document.getElementById("membersList");
  membersList.innerHTML = "";

  if (!members || members.length === 0) {
    membersList.innerHTML = "<li>No members yet.</li>";
    return;
  }

  members.forEach((member) => {
    const li = document.createElement("li");
    li.textContent = `${member.name} (${member.email})`;
    membersList.appendChild(li);
  });
}

function renderGroupExpenses(expenses) {
  const expensesList = document.getElementById("expensesList");
  expensesList.innerHTML = "";

  if (!expenses || expenses.length === 0) {
    expensesList.innerHTML = "<li>No expenses yet.</li>";
    return;
  }

  expenses.forEach((expense) => {
    const li = document.createElement("li");
    li.innerHTML = `<strong>${expense.description}</strong><br>₹${Number(expense.amount).toFixed(2)} paid by ${expense.paid_by_name || "Unknown"}`;
    expensesList.appendChild(li);
  });
}

function renderGroupBalances(group) {
  const balancesList = document.getElementById("groupBalances");
  balancesList.innerHTML = "";

  if (!group || !group.members || group.members.length === 0) {
    balancesList.innerHTML = "<li>No balances yet.</li>";
    return;
  }

  const balanceMap = {};
  group.members.forEach((member) => {
    balanceMap[member.id] = { name: member.name, balance: 0 };
  });

  (group.expenses || []).forEach((expense) => {
    const amount = Number(expense.amount);
    const share = amount / group.members.length;
    const payer = expense.paid_by;

    if (balanceMap[payer]) {
      balanceMap[payer].balance += amount;
    }

    group.members.forEach((member) => {
      balanceMap[member.id].balance -= share;
    });
  });

  Object.values(balanceMap).forEach((member) => {
    const li = document.createElement("li");
    li.className = member.balance >= 0 ? "positive" : "negative";
    const formatted = member.balance >= 0 ? `+₹${member.balance.toFixed(2)}` : `-₹${Math.abs(member.balance).toFixed(2)}`;
    li.innerHTML = `<strong>${member.name}</strong> – ${formatted}`;
    balancesList.appendChild(li);
  });
}

function renderGroupSettlements(group) {
  const settlementList = document.getElementById("groupSettlements");
  settlementList.innerHTML = "";

  if (!group || !group.members || group.members.length === 0) {
    settlementList.innerHTML = "<li>No settlements yet.</li>";
    return;
  }

  const balanceMap = {};
  group.members.forEach((member) => {
    balanceMap[member.id] = { id: member.id, name: member.name, amount: 0 };
  });

  (group.expenses || []).forEach((expense) => {
    const amount = Number(expense.amount);
    const share = amount / group.members.length;
    const payer = expense.paid_by;

    if (balanceMap[payer]) {
      balanceMap[payer].amount += amount;
    }

    group.members.forEach((member) => {
      balanceMap[member.id].amount -= share;
    });
  });

  const debtors = Object.values(balanceMap)
    .filter((m) => m.amount < -0.01)
    .map((m) => ({ ...m }))
    .sort((a, b) => a.amount - b.amount);
  const creditors = Object.values(balanceMap)
    .filter((m) => m.amount > 0.01)
    .map((m) => ({ ...m }))
    .sort((a, b) => b.amount - a.amount);

  const settlements = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const amount = Math.min(-debtor.amount, creditor.amount);
    settlements.push({ from: debtor.name, to: creditor.name, amount });
    debtor.amount += amount;
    creditor.amount -= amount;

    if (Math.abs(debtor.amount) < 0.01) i += 1;
    if (Math.abs(creditor.amount) < 0.01) j += 1;
  }

  if (settlements.length === 0) {
    settlementList.innerHTML = "<li>No settlements needed.</li>";
    return;
  }

  settlements.forEach((settlement) => {
    const li = document.createElement("li");
    li.className = "negative";
    li.innerHTML = `<strong>${settlement.from}</strong> owes <strong>${settlement.to}</strong> -₹${settlement.amount.toFixed(2)}`;
    settlementList.appendChild(li);
  });
}

function populatePaidBy(members) {
  const paidBySelect = document.getElementById("paidBy");
  paidBySelect.innerHTML = "";

  if (!members || members.length === 0) {
    paidBySelect.innerHTML = "<option value=''>No members</option>";
    return;
  }

  members.forEach((member) => {
    const option = document.createElement("option");
    option.value = member.id;
    option.textContent = `${member.name} (${member.email})`;
    paidBySelect.appendChild(option);
  });
}

function addMemberToGroup(groupId) {
  state.selectedGroupId = groupId;
  document.getElementById("memberEmail").value = "";
  document.getElementById("memberError").textContent = "";
  showModal("addMemberModal");
}

function handleAddMember(event) {
  event.preventDefault();
  const memberEmail = document.getElementById("memberEmail").value.trim().toLowerCase();
  const errorText = document.getElementById("memberError");
  errorText.textContent = "";

  if (!memberEmail) {
    errorText.textContent = "Please enter a registered user email.";
    return;
  }

  if (!state.selectedGroupId) {
    errorText.textContent = "Group not selected.";
    return;
  }

  apiCall("POST", `/groups/${state.selectedGroupId}/members`, { email: memberEmail })
    .then((member) => {
      if (state.currentGroup && state.currentGroup.members) {
        state.currentGroup.members.push(member);
        renderGroupMembers(state.currentGroup.members);
      }
      hideModal("addMemberModal");
      loadGroups(); // Refresh to show the group to the added member
    })
    .catch((error) => {
      errorText.textContent = error.message;
    });
}

function handleAddExpense(event) {
  event.preventDefault();

  const description = document.getElementById("expenseDesc").value.trim();
  const amount = parseFloat(document.getElementById("expenseAmount").value);
  const paidBy = parseInt(document.getElementById("paidBy").value, 10);
  const splitType = document.getElementById("splitType").value;
  const errorText = document.getElementById("expenseError");
  errorText.textContent = "";

  if (!description || isNaN(amount) || amount <= 0 || !paidBy) {
    errorText.textContent = "Please provide valid expense details.";
    return;
  }

  const groupId = state.selectedGroupId;
  if (!groupId) {
    errorText.textContent = "Group not selected.";
    return;
  }

  const splitDetails = {};
  if (splitType !== "equal") {
    splitDetails.mode = splitType;
  }

  apiCall("POST", "/expenses", {
    description,
    amount,
    group_id: groupId,
    paid_by: paidBy,
    split_type: splitType,
    split_details: splitDetails
  })
    .then(() => {
      document.getElementById("expenseForm").reset();
      hideModal("addExpenseModal");
      loadGroups(); // Refresh dashboard balance
      openGroup(groupId);
    })
    .catch((error) => {
      errorText.textContent = error.message;
    });
}

function settleGroup() {
  if (!state.currentGroup) return;
  if (!state.currentGroup.expenses || state.currentGroup.expenses.length === 0) {
    showConfirmDialog("Nothing to Settle", "Group balance is already settled.", "OK", () => {
      hideConfirmDialog();
    });
    return;
  }

  showConfirmDialog(
    "Settle Group",
    "Settle this group and clear all expense history? This will reset all balances to zero.",
    "Settle",
    () => {
      apiCall("POST", `/groups/${state.currentGroup.id}/settle`)
        .then(() => {
          hideConfirmDialog();
          loadGroups();
          hideModal("groupDetailModal");
        })
        .catch((error) => {
          hideConfirmDialog();
          alert("Unable to settle group: " + error.message);
        });
    }
  );
}

function deleteGroup() {
  if (!state.currentGroup) return;

  showConfirmDialog(
    "Delete Group",
    "Delete this group and all its data? This cannot be undone.",
    "Delete",
    () => {
      apiCall("DELETE", `/groups/${state.currentGroup.id}`)
        .then(() => {
          hideConfirmDialog();
          hideModal("groupDetailModal");
          state.currentGroup = null;
          state.selectedGroupId = null;
          loadGroups();
        })
        .catch((error) => {
          hideConfirmDialog();
          alert("Unable to delete group: " + error.message);
        });
    }
  );
}

function handleLogout() {
  clearAuth();
  hideAllModals();
  document.getElementById("dashboard").classList.add("hidden");
  showLogin();
}
function showLoginModal() {
  hideAllModals();
  document.getElementById("loginModal").classList.remove("hidden");
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("loginForm")?.addEventListener("submit", handleLogin);
  document.getElementById("registerForm")?.addEventListener("submit", handleRegister);
  document.getElementById("groupForm")?.addEventListener("submit", handleCreateGroup);
  document.getElementById("memberForm")?.addEventListener("submit", handleAddMember);
  document.getElementById("expenseForm")?.addEventListener("submit", handleAddExpense);

  document.getElementById("showRegister")?.addEventListener("click", showRegister);
  document.getElementById("showLogin")?.addEventListener("click", showLogin);
  document.getElementById("logoutBtn")?.addEventListener("click", handleLogout);
  document.getElementById("createGroupBtn")?.addEventListener("click", () => showModal("createGroupModal"));
  document.getElementById("closeGroupModal")?.addEventListener("click", () => hideModal("createGroupModal"));
  document.getElementById("closeMemberModal")?.addEventListener("click", () => hideModal("addMemberModal"));
  document.getElementById("closeGroupDetail")?.addEventListener("click", () => hideModal("groupDetailModal"));
  document.getElementById("showAddMemberModal")?.addEventListener("click", () => {
    if (state.currentGroup) {
      state.selectedGroupId = state.currentGroup.id;
      showModal("addMemberModal");
    }
  });
  document.getElementById("addExpenseBtn")?.addEventListener("click", () => {
    if (state.currentGroup) {
      state.selectedGroupId = state.currentGroup.id;
      document.getElementById("expenseForm").reset();
      document.getElementById("expenseError").textContent = "";
      showModal("addExpenseModal");
    }
  });
  document.getElementById("settleGroupBtn")?.addEventListener("click", settleGroup);
  document.getElementById("deleteGroupBtn")?.addEventListener("click", deleteGroup);
  document.getElementById("cancelConfirmBtn")?.addEventListener("click", hideConfirmDialog);
  document.getElementById("confirmActionBtn")?.addEventListener("click", () => {
    if (typeof confirmActionCallback === "function") {
      confirmActionCallback();
    }
  });
  document.getElementById("closeExpenseModal")?.addEventListener("click", () => hideModal("addExpenseModal"));

  const token = getToken();
  const user = getCurrentUser();

  if (token && user) {
    showDashboard();
  } else {
    clearAuth();
    showLogin();
  }
});
const ACCOUNT_STORAGE_PREFIX = "lbsradarn.passwordHash:";
const ACTIVE_ACCOUNT_KEY = "lbsradarn.activeAccount";
const DEFAULT_THEME_COLOR = "#000000";
const SOCIAL_NETWORKS = {
    instagram: { label: "Instagram", domain: "instagram.com" },
    tiktok: { label: "TikTok", domain: "tiktok.com" },
    snapchat: { label: "Snapchat", domain: "snapchat.com" }
};

function getActiveAccount() {
    const email = localStorage.getItem(ACTIVE_ACCOUNT_KEY);
    if (!email) {
        return null;
    }

    const storedAccount = localStorage.getItem(ACCOUNT_STORAGE_PREFIX + email);
    if (!storedAccount) {
        return null;
    }

    let account;
    try {
        account = JSON.parse(storedAccount);
    } catch {
        account = { passwordHash: storedAccount };
    }

    if (!account || typeof account !== "object") {
        throw new Error("Stored account has an invalid format.");
    }

    return {
        email: email,
        ...account,
        username: typeof account.username === "string"
            ? account.username
            : localStorage.getItem("username") || ""
    };
}

function saveActiveAccount(account) {
    const { email, ...accountData } = account;
    localStorage.setItem(ACCOUNT_STORAGE_PREFIX + email, JSON.stringify(accountData));
}

// Choose readable text for the saved background color and share it across signed-in pages.
function applyAccountTheme(account) {
    const storedColor = account && typeof account.themeColor === "string"
        ? account.themeColor
        : DEFAULT_THEME_COLOR;
    const backgroundColor = /^#[0-9a-f]{6}$/i.test(storedColor) ? storedColor : DEFAULT_THEME_COLOR;
    const linearChannels = [1, 3, 5].map(function(start) {
        const channel = parseInt(backgroundColor.slice(start, start + 2), 16) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    const luminance = 0.2126 * linearChannels[0]
        + 0.7152 * linearChannels[1]
        + 0.0722 * linearChannels[2];
    document.documentElement.style.setProperty("--lbs-theme-background", backgroundColor);
    document.documentElement.style.setProperty(
        "--lbs-theme-foreground",
        luminance > 0.45 ? "#111111" : "#ffffff"
    );
}

// Accept only HTTPS URLs belonging to the matching social network.
function normalizeSocialLink(platform, value) {
    const link = typeof value === "string" ? value.trim() : "";
    if (!link) {
        return null;
    }

    const network = SOCIAL_NETWORKS[platform];
    if (!network || link.length > 200) {
        return false;
    }

    try {
        const parsedLink = new URL(link);
        if (
            parsedLink.protocol !== "https:"
            || parsedLink.username
            || parsedLink.password
            || (parsedLink.hostname !== network.domain
                && !parsedLink.hostname.endsWith(`.${network.domain}`))
        ) {
            return false;
        }
        return parsedLink.toString();
    } catch {
        return false;
    }
}

// Build profile links as text-based anchors so saved values are never inserted as HTML.
function renderSocialLinks(container, socialLinks) {
    if (!container) {
        return;
    }

    container.replaceChildren();
    Object.entries(SOCIAL_NETWORKS).forEach(function([platform, network]) {
        const safeLink = normalizeSocialLink(platform, socialLinks && socialLinks[platform]);
        if (!safeLink) {
            return;
        }

        const item = document.createElement("li");
        const link = document.createElement("a");
        link.href = safeLink;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = network.label;
        item.append(link);
        container.append(item);
    });
}

function displayname() {
    const displayName = document.getElementById("display-name");
    if (!displayName) {
        return;
    }

    const account = getActiveAccount();
    displayName.textContent = account ? account.username : "";
}

function displayProfilePicture(profilePictureOverride) {
    const account = getActiveAccount();
    const profilePicture = typeof profilePictureOverride === "string"
        ? profilePictureOverride
        : account && typeof account.profilePicture === "string"
        ? account.profilePicture
        : "normalpfp.svg";

    document.querySelectorAll("#profile-picture-display").forEach(function(image) {
        image.src = profilePicture;
        if (profilePicture !== "normalpfp.svg") {
            image.onerror = function() {
                console.error("Kunde inte visa den sparade profilbilden.");
                image.onerror = null;
                image.src = "normalpfp.svg";
            };
        } else {
            image.onerror = null;
        }
    });
}

// Apply each account's saved theme before rendering the current page.
applyAccountTheme(getActiveAccount());
displayname();
displayProfilePicture();

const profilePictureInput = document.getElementById("profile-picture-input");
const changeProfilePictureButton = document.getElementById("change-profile-picture-button");

if (profilePictureInput && changeProfilePictureButton) {
    changeProfilePictureButton.addEventListener("click", function() {
        if (!getActiveAccount()) {
            alert("Du måste vara inloggad för att byta profilbild.");
            return;
        }

        profilePictureInput.click();
    });

    profilePictureInput.addEventListener("change", function() {
        const file = profilePictureInput.files && profilePictureInput.files[0];
        if (!file) {
            return;
        }

        if (!file.type.startsWith("image/")) {
            alert("Välj en bildfil.");
            profilePictureInput.value = "";
            return;
        }

        const reader = new FileReader();
        reader.onerror = function() {
            console.error("Kunde inte läsa profilbilden.", reader.error);
            alert("Bilden kunde inte läsas. Försök igen.");
            profilePictureInput.value = "";
        };
        reader.onload = function() {
            if (typeof reader.result !== "string") {
                console.error("Profilbilden lästes inte in som en data-URL.");
                alert("Bilden kunde inte läsas. Försök igen.");
                profilePictureInput.value = "";
                return;
            }

            const image = new Image();
            image.onerror = function() {
                console.error("Kunde inte visa den valda profilbilden.");
                alert("Bilden kunde inte öppnas. Försök med en annan bild.");
                profilePictureInput.value = "";
            };
            image.onload = async function() {
                if (!image.naturalWidth || !image.naturalHeight) {
                    console.error("Profilbilden saknar giltiga bildmått.");
                    alert("Bilden kunde inte behandlas. Försök med en annan bild.");
                    profilePictureInput.value = "";
                    return;
                }

                const maxDimension = 256;
                const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
                const canvas = document.createElement("canvas");
                canvas.width = Math.round(image.naturalWidth * scale);
                canvas.height = Math.round(image.naturalHeight * scale);

                const context = canvas.getContext("2d");
                if (!context) {
                    console.error("Kunde inte skapa en canvas för profilbilden.");
                    alert("Bilden kunde inte behandlas. Försök igen.");
                    profilePictureInput.value = "";
                    return;
                }

                try {
                    context.fillStyle = "#fff";
                    context.fillRect(0, 0, canvas.width, canvas.height);
                    context.drawImage(image, 0, 0, canvas.width, canvas.height);

                    const account = getActiveAccount();
                    if (!account) {
                        alert("Du måste vara inloggad för att byta profilbild.");
                        return;
                    }

                    account.profilePicture = canvas.toDataURL("image/jpeg", 0.8);
                    const response = await fetch("/api/users/profile", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            email: account.email,
                            profilePicture: account.profilePicture
                        })
                    });
                    if (!response.ok) {
                        throw new Error(`Servern svarade med status ${response.status}.`);
                    }

                    saveActiveAccount(account);
                    displayProfilePicture(account.profilePicture);
                } catch (error) {
                    console.error("Kunde inte spara profilbilden:", error);
                    alert("Profilbilden kunde inte delas. Kontrollera anslutningen och försök igen.");
                } finally {
                    profilePictureInput.value = "";
                }
            };
            image.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

const profileCard = document.getElementById("profile-card");
if (profileCard) {
    const profileCardPicture = document.getElementById("profile-card-picture");
    const profileCardName = document.getElementById("profile-card-name");
    const profileCardStatus = document.getElementById("profile-card-status");
    const profileCardFeedback = document.getElementById("profile-card-feedback");
    const profileCardSocialLinks = document.getElementById("profile-card-social-links");
    const yesButton = document.getElementById("yes");
    const noButton = document.getElementById("no");
    const reportProfileButton = document.getElementById("report-profile-button");
    let profiles = [];
    let currentProfileIndex = 0;
    let isSendingRequest = false;

    function showNextProfile() {
        if (currentProfileIndex >= profiles.length) {
            profileCard.hidden = true;
            if (reportProfileButton) {
                reportProfileButton.hidden = true;
            }
            profileCardStatus.textContent = profiles.length
                ? "Du har sett alla tillgängliga profiler."
                : "Det finns inga nya profiler att visa just nu.";
            yesButton.disabled = true;
            noButton.disabled = true;
            return;
        }

        const profile = profiles[currentProfileIndex];
        profileCard.hidden = false;
        if (reportProfileButton) {
            reportProfileButton.dataset.reportTargetId = profile.id;
            reportProfileButton.dataset.reportTargetName = profile.username;
            reportProfileButton.hidden = false;
        }
        profileCardName.textContent = profile.username;
        renderSocialLinks(profileCardSocialLinks, profile.socialLinks);
        profileCardFeedback.textContent = "";
        profileCardPicture.onerror = function() {
            profileCardPicture.onerror = null;
            profileCardPicture.src = "normalpfp.svg";
        };
        profileCardPicture.src = profile.profilePicture || "normalpfp.svg";
        profileCardStatus.textContent = `${currentProfileIndex + 1} av ${profiles.length}`;
        yesButton.disabled = false;
        noButton.disabled = false;
    }

    async function loadProfiles() {
        const account = getActiveAccount();
        if (!account) {
            profileCard.hidden = true;
            profileCardStatus.textContent = "Logga in för att se profiler.";
            return;
        }

        try {
            const response = await fetch(`/api/users/profiles?exclude=${encodeURIComponent(account.email)}`);
            if (!response.ok) {
                throw new Error(`Servern svarade med status ${response.status}.`);
            }

            const result = await response.json();
            if (!Array.isArray(result.profiles)) {
                throw new Error("Servern returnerade en ogiltig profillista.");
            }

            const seenProfileIds = new Set();
            profiles = result.profiles.filter(profile => {
                if (
                    !profile
                    || typeof profile.id !== "string"
                    || typeof profile.username !== "string"
                    || !profile.username.trim()
                    || seenProfileIds.has(profile.id)
                ) {
                    return false;
                }

                seenProfileIds.add(profile.id);
                return true;
            });
            currentProfileIndex = 0;
            showNextProfile();
        } catch (error) {
            console.error("Kunde inte hämta profiler:", error);
            profileCard.hidden = true;
            profileCardStatus.textContent = "Profilerna kunde inte laddas. Försök igen senare.";
        }
    }

    yesButton.addEventListener("click", async function() {
        if (isSendingRequest || profiles.length === 0) {
            return;
        }

        const profile = profiles[currentProfileIndex];
        const account = getActiveAccount();
        isSendingRequest = true;
        yesButton.disabled = true;
        noButton.disabled = true;
        profileCardFeedback.textContent = "Skickar förfrågan...";

        try {
            const response = await fetch("/api/users/requests", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ fromEmail: account.email, toId: profile.id })
            });
            if (!response.ok) {
                throw new Error(`Servern svarade med status ${response.status}.`);
            }

            const result = await response.json();
            profileCardFeedback.textContent = result.status === "accepted"
                ? "Ni är redan anslutna."
                : "Förfrågan skickad.";
        } catch (error) {
            console.error("Kunde inte skicka förfrågan:", error);
            profileCardFeedback.textContent = "Förfrågan kunde inte skickas.";
            isSendingRequest = false;
            yesButton.disabled = false;
            noButton.disabled = false;
            return;
        }

        profiles.splice(currentProfileIndex, 1);
        if (currentProfileIndex >= profiles.length) {
            await loadProfiles();
        } else {
            showNextProfile();
        }
        isSendingRequest = false;
    });
    noButton.addEventListener("click", async function() {
        if (isSendingRequest || currentProfileIndex >= profiles.length) {
            return;
        }

        const account = getActiveAccount();
        const profile = profiles[currentProfileIndex];
        isSendingRequest = true;
        yesButton.disabled = true;
        noButton.disabled = true;
        profileCardFeedback.textContent = "Sparar...";

        try {
            const response = await fetch("/api/users/skip", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: account.email, targetId: profile.id })
            });
            if (!response.ok) {
                throw new Error(`Servern svarade med status ${response.status}.`);
            }
        } catch (error) {
            console.error("Kunde inte spara nekandet:", error);
            profileCardFeedback.textContent = "Valet kunde inte sparas. Försök igen.";
            isSendingRequest = false;
            yesButton.disabled = false;
            noButton.disabled = false;
            return;
        }

        currentProfileIndex += 1;
        if (currentProfileIndex >= profiles.length) {
            await loadProfiles();
        } else {
            showNextProfile();
        }
        isSendingRequest = false;
    });

    loadProfiles();
}

const incomingRequests = document.getElementById("incoming-requests");
if (incomingRequests) {
    const incomingRequestsToggle = document.getElementById("incoming-requests-toggle");
    const incomingRequestsCount = document.getElementById("incoming-requests-count");
    const requestsStatus = document.getElementById("requests-status");
    const requestsList = document.getElementById("requests-list");

    incomingRequestsToggle.addEventListener("click", function() {
        const isOpening = incomingRequests.hidden;
        incomingRequests.hidden = !isOpening;
        incomingRequestsToggle.setAttribute("aria-expanded", String(isOpening));
    });

    async function loadIncomingRequests() {
        const account = getActiveAccount();
        if (!account) {
            requestsStatus.textContent = "Logga in för att se dina förfrågningar.";
            return;
        }

        try {
            const response = await fetch(`/api/users/requests?email=${encodeURIComponent(account.email)}`);
            if (!response.ok) {
                throw new Error(`Servern svarade med status ${response.status}.`);
            }

            const result = await response.json();
            if (!Array.isArray(result.requests)) {
                throw new Error("Servern returnerade en ogiltig lista med förfrågningar.");
            }

            incomingRequestsCount.textContent = String(result.requests.length);
            requestsList.replaceChildren();
            if (result.requests.length === 0) {
                requestsStatus.textContent = "Du har inga nya förfrågningar.";
                return;
            }

            requestsStatus.textContent = "";
            result.requests.forEach(function(request) {
                const card = document.createElement("article");
                card.className = "request-card";

                const image = document.createElement("img");
                image.src = request.profilePicture || "normalpfp.svg";
                image.alt = "";
                image.onerror = function() {
                    image.onerror = null;
                    image.src = "normalpfp.svg";
                };

                const name = document.createElement("p");
                name.className = "request-card-name";
                name.textContent = request.username;

                const acceptButton = document.createElement("button");
                acceptButton.type = "button";
                acceptButton.textContent = "Acceptera";
                acceptButton.addEventListener("click", async function() {
                    acceptButton.disabled = true;
                    acceptButton.textContent = "Accepterar...";
                    try {
                        const acceptResponse = await fetch("/api/users/requests/accept", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ email: account.email, requestId: request.id })
                        });
                        if (!acceptResponse.ok) {
                            throw new Error(`Servern svarade med status ${acceptResponse.status}.`);
                        }
                        await loadIncomingRequests();
                    } catch (error) {
                        console.error("Kunde inte acceptera förfrågan:", error);
                        acceptButton.disabled = false;
                        acceptButton.textContent = "Acceptera";
                        requestsStatus.textContent = "Förfrågan kunde inte accepteras. Försök igen.";
                    }
                });

                card.append(image, name, acceptButton);
                requestsList.append(card);
            });
        } catch (error) {
            console.error("Kunde inte hämta förfrågningar:", error);
            requestsStatus.textContent = "Förfrågningarna kunde inte laddas. Försök igen senare.";
        }
    }

    loadIncomingRequests();
}

const friendsSidebar = document.getElementById("friends-sidebar");
const friendsSidebarList = document.getElementById("friends-sidebar-list");
const profileFriendsToggle = document.getElementById("toggle-profile-friends");
const profileFriendsList = document.getElementById("profile-friends-list");
const profileFriendsItems = document.getElementById("profile-friends-items");
const friendsSidebarStatus = document.getElementById("friends-sidebar-status");
const friendsSearchInput = document.getElementById("friends-search");
const friendsSearchStatus = document.getElementById("friends-search-status");
const profileFriendsStatus = document.getElementById("profile-friends-status");
const removeFriendDialog = document.getElementById("remove-friend-dialog");

if (friendsSidebar || profileFriendsToggle) {
    let friends = [];
    let friendToRemove = null;
    const confirmRemoveFriendButton = document.getElementById("confirm-remove-friend");
    const cancelRemoveFriendButton = document.getElementById("cancel-remove-friend");
    const removeFriendMessage = document.getElementById("remove-friend-message");
    const addFriendToggle = document.getElementById("add-friend-toggle");
    const addFriendPanel = document.getElementById("add-friend-panel");
    const peopleSearchForm = document.getElementById("people-search-form");
    const peopleSearchInput = document.getElementById("people-search");
    const peopleSearchStatus = document.getElementById("people-search-status");
    const peopleSearchResults = document.getElementById("people-search-results");

    function renderFriends() {
        [friendsSidebarList, profileFriendsItems].forEach(function(container) {
            if (!container) {
                return;
            }

            container.replaceChildren();
            const searchTerm = container === friendsSidebarList && friendsSearchInput
                ? friendsSearchInput.value.trim().toLowerCase()
                : "";
            const visibleFriends = friends.filter(friend =>
                friend.username.toLowerCase().includes(searchTerm)
            );
            visibleFriends.forEach(function(friend) {
                const row = document.createElement("article");
                row.className = "friend-row";

                const image = document.createElement("img");
                image.src = friend.profilePicture || "normalpfp.svg";
                image.alt = "";
                image.onerror = function() {
                    image.onerror = null;
                    image.src = "normalpfp.svg";
                };

                const openChatButton = document.createElement("button");
                openChatButton.className = "friend-open-button";
                openChatButton.type = "button";
                openChatButton.setAttribute("aria-label", `Öppna chatten med ${friend.username}`);
                openChatButton.addEventListener("click", function() {
                    window.location.href = `chatt.html?friendId=${encodeURIComponent(friend.id)}`;
                });

                const name = document.createElement("span");
                name.className = "friend-row-name";
                name.textContent = friend.username;
                openChatButton.append(image, name);

                const removeButton = document.createElement("button");
                removeButton.className = "friend-remove-button";
                removeButton.type = "button";
                removeButton.textContent = "×";
                removeButton.setAttribute("aria-label", `Ta bort ${friend.username}`);
                removeButton.addEventListener("click", function() {
                    friendToRemove = friend;
                    removeFriendMessage.textContent =
                        `Är du säker på att du vill ta bort ${friend.username}? Personen tas även bort från din konversationslista.`;
                    removeFriendDialog.showModal();
                });

                row.append(openChatButton, removeButton);
                container.append(row);
            });
        });

        const emptyMessage = friends.length ? "" : "Du har inga vänner ännu.";
        if (friendsSidebarStatus) {
            friendsSidebarStatus.textContent = emptyMessage;
        }
        if (profileFriendsStatus) {
            profileFriendsStatus.textContent = emptyMessage;
        }
        if (friendsSearchStatus && friendsSearchInput) {
            const hasQuery = friendsSearchInput.value.trim().length > 0;
            friendsSearchStatus.textContent = hasQuery && friendsSidebarList.children.length === 0
                ? "Inga vänner matchade sökningen."
                : "";
            friendsSearchStatus.hidden = !friendsSearchStatus.textContent;
        }
    }

    async function loadFriends() {
        const account = getActiveAccount();
        if (!account) {
            friends = [];
            renderFriends();
            if (friendsSidebarStatus) {
                friendsSidebarStatus.textContent = "Logga in för att se din vänlista.";
            }
            if (profileFriendsStatus) {
                profileFriendsStatus.textContent = "Logga in för att se din vänlista.";
            }
            return;
        }

        if (friendsSidebarStatus) {
            friendsSidebarStatus.textContent = "Laddar vänlistan...";
        }
        if (profileFriendsStatus && profileFriendsList && !profileFriendsList.hidden) {
            profileFriendsStatus.textContent = "Laddar vänlistan...";
        }

        try {
            const response = await fetch(`/api/users/friends?email=${encodeURIComponent(account.email)}`);
            if (!response.ok) {
                throw new Error(`Servern svarade med status ${response.status}.`);
            }

            const result = await response.json();
            if (!Array.isArray(result.friends)) {
                throw new Error("Servern returnerade en ogiltig vänlista.");
            }

            const seenIds = new Set();
            friends = result.friends.filter(function(friend) {
                if (
                    !friend
                    || typeof friend.id !== "string"
                    || typeof friend.username !== "string"
                    || seenIds.has(friend.id)
                ) {
                    return false;
                }
                seenIds.add(friend.id);
                return true;
            });
            renderFriends();
        } catch (error) {
            console.error("Kunde inte hämta vänlistan:", error);
            if (friendsSidebarStatus) {
                friendsSidebarStatus.textContent = "Vänlistan kunde inte laddas. Försök igen.";
            }
            if (profileFriendsStatus && profileFriendsList && !profileFriendsList.hidden) {
                profileFriendsStatus.textContent = "Vänlistan kunde inte laddas. Försök igen.";
            }
        }
    }

    if (friendsSidebar) {
        loadFriends();
    }

    if (friendsSearchInput) {
        friendsSearchInput.addEventListener("input", renderFriends);
    }

    if (addFriendToggle && addFriendPanel) {
        addFriendToggle.addEventListener("click", function() {
            const isOpening = addFriendPanel.hidden;
            addFriendPanel.hidden = !isOpening;
            addFriendToggle.setAttribute("aria-expanded", String(isOpening));
        });
    }

    if (peopleSearchForm && peopleSearchInput && peopleSearchStatus && peopleSearchResults) {
        peopleSearchForm.addEventListener("submit", async function(event) {
            event.preventDefault();
            const account = getActiveAccount();
            const searchTerm = peopleSearchInput.value.trim();
            if (!account) {
                peopleSearchStatus.textContent = "Logga in för att söka efter användare.";
                return;
            }
            if (searchTerm.length < 2) {
                peopleSearchStatus.textContent = "Skriv minst två tecken för att söka.";
                return;
            }

            peopleSearchStatus.textContent = "Söker...";
            peopleSearchResults.replaceChildren();
            try {
                const response = await fetch(
                    `/api/users/profiles?exclude=${encodeURIComponent(account.email)}&search=${encodeURIComponent(searchTerm)}`
                );
                if (!response.ok) {
                    throw new Error(`Servern svarade med status ${response.status}.`);
                }

                const result = await response.json();
                if (!Array.isArray(result.profiles)) {
                    throw new Error("Servern returnerade en ogiltig användarlista.");
                }
                if (result.profiles.length === 0) {
                    peopleSearchStatus.textContent = "Inga användare hittades.";
                    return;
                }

                peopleSearchStatus.textContent = `${result.profiles.length} användare hittades.`;
                result.profiles.forEach(function(profile) {
                    const row = document.createElement("article");
                    row.className = "people-search-result";

                    const image = document.createElement("img");
                    image.src = profile.profilePicture || "normalpfp.svg";
                    image.alt = "";
                    image.onerror = function() {
                        image.onerror = null;
                        image.src = "normalpfp.svg";
                    };

                    const name = document.createElement("p");
                    name.className = "people-search-result-name";
                    name.textContent = profile.username;

                    const addButton = document.createElement("button");
                    addButton.className = "add-friend-button";
                    addButton.type = "button";
                    addButton.textContent = "Lägg till vän";
                    addButton.addEventListener("click", async function() {
                        addButton.disabled = true;
                        addButton.textContent = "Skickar...";
                        try {
                            const addResponse = await fetch("/api/users/requests", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ fromEmail: account.email, toId: profile.id })
                            });
                            if (!addResponse.ok) {
                                throw new Error(`Servern svarade med status ${addResponse.status}.`);
                            }
                            const addResult = await addResponse.json();
                            addButton.textContent = addResult.status === "accepted"
                                ? "Redan vänner"
                                : "Förfrågan skickad";
                        } catch (error) {
                            console.error("Kunde inte skicka vänförfrågan:", error);
                            addButton.disabled = false;
                            addButton.textContent = "Försök igen";
                        }
                    });

                    row.append(image, name, addButton);
                    peopleSearchResults.append(row);
                });
            } catch (error) {
                console.error("Kunde inte söka efter användare:", error);
                peopleSearchStatus.textContent = "Sökningen misslyckades. Försök igen.";
            }
        });
    }

    if (profileFriendsToggle && profileFriendsList) {
        profileFriendsToggle.addEventListener("click", function() {
            const isOpening = profileFriendsList.hidden;
            profileFriendsList.hidden = !isOpening;
            profileFriendsToggle.setAttribute("aria-expanded", String(isOpening));
            profileFriendsToggle.textContent = isOpening ? "Dölj vänlista" : "Visa vänlista";
            if (isOpening) {
                loadFriends();
            }
        });
    }

    cancelRemoveFriendButton.addEventListener("click", function() {
        removeFriendDialog.close();
        friendToRemove = null;
    });

    removeFriendDialog.addEventListener("click", function(event) {
        if (event.target === removeFriendDialog) {
            removeFriendDialog.close();
            friendToRemove = null;
        }
    });

    confirmRemoveFriendButton.addEventListener("click", async function() {
        const account = getActiveAccount();
        if (!account || !friendToRemove) {
            return;
        }

        confirmRemoveFriendButton.disabled = true;
        confirmRemoveFriendButton.textContent = "Tar bort...";
        try {
            const response = await fetch("/api/users/friends/remove", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: account.email, friendId: friendToRemove.id })
            });
            if (!response.ok) {
                throw new Error(`Servern svarade med status ${response.status}.`);
            }

            removeFriendDialog.close();
            friendToRemove = null;
            await loadFriends();
        } catch (error) {
            console.error("Kunde inte ta bort vännen:", error);
            removeFriendMessage.textContent = "Vännen kunde inte tas bort. Försök igen.";
        } finally {
            confirmRemoveFriendButton.disabled = false;
            confirmRemoveFriendButton.textContent = "Ta bort";
        }
    });
}

window.addEventListener("storage", function(event) {
    if (event.key === ACTIVE_ACCOUNT_KEY || (event.key && event.key.startsWith(ACCOUNT_STORAGE_PREFIX))) {
        applyAccountTheme(getActiveAccount());
        displayname();
        displayProfilePicture();
    }
});

// Save the profile's color choice on the account so it follows the user between pages.
const themeColorPicker = document.getElementById("color-switch");
if (themeColorPicker) {
    const account = getActiveAccount();
    const initialColor = account && /^#[0-9a-f]{6}$/i.test(account.themeColor)
        ? account.themeColor
        : DEFAULT_THEME_COLOR;
    themeColorPicker.value = initialColor;
    applyAccountTheme(account);

    themeColorPicker.addEventListener("input", function() {
        const activeAccount = getActiveAccount();
        if (!activeAccount) {
            alert("Du måste vara inloggad för att spara ett färgtema.");
            return;
        }

        activeAccount.themeColor = themeColorPicker.value;
        try {
            saveActiveAccount(activeAccount);
            applyAccountTheme(activeAccount);
        } catch (error) {
            console.error("Kunde inte spara färgtemat:", error);
            alert("Färgtemat kunde inte sparas. Kontrollera webbläsarens lagringsutrymme.");
        }
    });
}

// Load and persist the account's social links, and publish them to the shared profile record.
const profileSocialForm = document.getElementById("profile-social-form");
if (profileSocialForm) {
    const profileSocialStatus = document.getElementById("profile-social-status");
    const profileSocialList = document.getElementById("profile-social-links");
    const activeAccount = getActiveAccount();
    const socialLinks = activeAccount && activeAccount.socialLinks
        ? activeAccount.socialLinks
        : {};

    Object.keys(SOCIAL_NETWORKS).forEach(function(platform) {
        const field = profileSocialForm.elements.namedItem(platform);
        if (field && socialLinks[platform]) {
            field.value = socialLinks[platform];
        }
    });
    renderSocialLinks(profileSocialList, socialLinks);

    profileSocialForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        const account = getActiveAccount();
        if (!account) {
            profileSocialStatus.textContent = "Logga in för att spara sociala medier.";
            return;
        }

        const updatedLinks = {};
        for (const platform of Object.keys(SOCIAL_NETWORKS)) {
            const field = profileSocialForm.elements.namedItem(platform);
            const normalizedLink = normalizeSocialLink(platform, field ? field.value : "");
            if (normalizedLink === false) {
                profileSocialStatus.textContent = `Ange en giltig HTTPS-länk till ${SOCIAL_NETWORKS[platform].label}.`;
                return;
            }
            updatedLinks[platform] = normalizedLink;
        }

        profileSocialStatus.textContent = "Sparar länkar...";
        try {
            const response = await fetch("/api/users/profile", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: account.email, socialLinks: updatedLinks })
            });
            if (!response.ok) {
                const result = await response.json().catch(() => ({}));
                throw new Error(result.error || `Servern svarade med status ${response.status}.`);
            }

            account.socialLinks = updatedLinks;
            saveActiveAccount(account);
            renderSocialLinks(profileSocialList, updatedLinks);
            profileSocialStatus.textContent = "Dina sociala medier har sparats.";
        } catch (error) {
            console.error("Kunde inte spara sociala medier:", error);
            profileSocialStatus.textContent = "Länkarna kunde inte sparas. Kontrollera anslutningen och försök igen.";
        }
    });
}
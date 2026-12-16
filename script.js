/* =========================================================
   CampusQuest · prototype interactions
   Front-end demo only. Authentication, attendance records,
   messaging and rewards must be backed by a trusted server
   before this is used by a real school.
   ========================================================= */

(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const elements = {
    navItems: $$('.nav-item[data-view]'),
    viewPanels: $$('.view-panel[data-panel]'),
    player: $('#player-character'),
    teacher: $('#teacher-ms-lee'),
    world: $('#game-world'),
    gameFrame: $('.game-frame'),
    coordinateLabel: $('#world-coordinates'),
    teacherButton: $('#request-teacher-help-button'),
    teacherDialog: $('#teacher-request-dialog'),
    teacherFeedback: $('#teacher-request-feedback'),
    detailDialog: $('#detail-dialog'),
    detailTitle: $('#detail-dialog-title'),
    detailEyebrow: $('#detail-dialog-eyebrow'),
    detailContent: $('#detail-dialog-content'),
    toastRegion: $('#toast-region'),
    coinBalance: $('#coin-balance'),
    shopCoinBalance: $('#shop-coin-balance'),
    attendanceCard: $('#attendance-access-status'),
    classworkCard: $('.classwork-item'),
    classworkNote: $('#classwork-access-note'),
    deskNavCount: $('[data-view="desk"] .nav-count'),
    shopItems: $$('.small-buy-button[data-item][data-cost]'),
    objectiveCard: $('.objective-card'),
    zoomLabel: $('#zoom-level'),
    movementHint: $('#movement-hint'),
    profileName: $('#profile-name'),
    profileRole: $('#profile-role'),
    profileAvatar: $('.profile-avatar'),
  };

  const STORAGE_KEY = 'campusquest-demo-state-v1';
  const INITIAL_COINS = 240;
  const TEACHER_PROXIMITY_PX = 105;
  const WORLD_BOUNDS = { minX: 5, maxX: 95, minY: 8, maxY: 90 };
  const locations = {
    'main-building': {
      name: 'Main Building',
      description: 'The heart of the school. Classrooms, staff offices and the front office are located here.',
      position: { x: 18, y: 37 },
    },
    library: {
      name: 'Library',
      description: 'A quiet study space for reading, research and independent work.',
      position: { x: 82, y: 37 },
    },
    'science-labs': {
      name: 'Science Labs',
      description: 'The science block for supervised experiments, demonstrations and practical lessons.',
      position: { x: 82, y: 65 },
    },
    cafeteria: {
      name: 'Cafeteria',
      description: 'The campus break area. Follow your school timetable and cafeteria rules.',
      position: { x: 20, y: 69 },
    },
    'sports-hall': {
      name: 'Sports Hall',
      description: 'The indoor activity zone for scheduled physical education and school events.',
      position: { x: 47, y: 35 },
    },
  };

  const defaults = {
    coins: INITIAL_COINS,
    ownedItems: [],
    objectiveVerified: false,
    teacherMode: false,
  };

  let state = loadState();
  let playerPosition = { x: 52, y: 64 };
  let teacherPosition = { x: 69, y: 36 };
  let zoom = 1;
  let moveFrame = 0;
  let movementCancel = null;
  let tourRunning = false;
  let assignmentFilterIndex = 0;
  const assignmentFilters = ['All subjects', 'Mathematics', 'Science', 'English'];

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!saved || typeof saved !== 'object') return { ...defaults };
      return {
        ...defaults,
        coins: Number.isFinite(Number(saved.coins)) ? Math.max(0, Number(saved.coins)) : INITIAL_COINS,
        ownedItems: Array.isArray(saved.ownedItems) ? saved.ownedItems.filter(item => typeof item === 'string') : [],
        objectiveVerified: Boolean(saved.objectiveVerified),
        teacherMode: false, // Never restore elevated demo privileges from local storage.
      };
    } catch (error) {
      console.warn('CampusQuest demo state could not be read:', error);
      return { ...defaults };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        coins: state.coins,
        ownedItems: state.ownedItems,
        objectiveVerified: state.objectiveVerified,
      }));
    } catch (error) {
      // The prototype remains usable in private browsing or storage-restricted contexts.
      console.warn('CampusQuest demo state could not be saved:', error);
    }
  }

  function showToast(message, duration = 2900) {
    if (!elements.toastRegion) return;
    const toast = document.createElement('div');
    toast.className = 'toast-message';
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    elements.toastRegion.appendChild(toast);
    window.setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(5px)';
      window.setTimeout(() => toast.remove(), 220);
    }, duration);
  }

  function showDetails(title, paragraphs = [], options = {}) {
    if (!elements.detailDialog) return;
    elements.detailEyebrow.textContent = options.eyebrow || 'CAMPUSQUEST';
    elements.detailTitle.textContent = title;
    elements.detailContent.replaceChildren();

    paragraphs.forEach(text => {
      const paragraph = document.createElement('p');
      paragraph.textContent = text;
      elements.detailContent.appendChild(paragraph);
    });

    if (options.action) {
      const actionButton = document.createElement('button');
      actionButton.type = 'button';
      actionButton.className = options.action.className || 'primary-button';
      actionButton.textContent = options.action.label;
      actionButton.addEventListener('click', () => {
        options.action.onClick();
      });
      elements.detailContent.appendChild(actionButton);
    }

    if (options.extraActions) {
      const actionRow = document.createElement('div');
      actionRow.className = 'dialog-actions';
      options.extraActions.forEach(action => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = action.className || 'secondary-button';
        button.textContent = action.label;
        button.addEventListener('click', action.onClick);
        actionRow.appendChild(button);
      });
      elements.detailContent.appendChild(actionRow);
    }

    openDialog(elements.detailDialog);
  }

  function openDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function closeDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else dialog.removeAttribute('open');
  }

  function setView(viewName) {
    const target = elements.viewPanels.find(panel => panel.dataset.panel === viewName);
    if (!target) return;

    elements.viewPanels.forEach(panel => {
      const active = panel === target;
      panel.classList.toggle('is-visible', active);
      panel.hidden = !active;
    });

    elements.navItems.forEach(item => {
      const active = item.dataset.view === viewName;
      item.classList.toggle('is-active', active);
      if (active) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });

    const heading = $('h1', target);
    if (heading) document.title = `${heading.textContent.trim()} | CampusQuest`;
    if (viewName === 'campus') {
      window.setTimeout(() => elements.world?.focus({ preventScroll: true }), 40);
    }
  }

  function updateCoinDisplay() {
    if (elements.coinBalance) elements.coinBalance.textContent = String(state.coins);
    if (elements.shopCoinBalance) elements.shopCoinBalance.textContent = String(state.coins);
    const wallet = $('.wallet-chip');
    if (wallet) wallet.setAttribute('aria-label', `Your balance: ${state.coins} Campus Coins`);
    $$('.quick-action-card').forEach(card => {
      if (card.textContent.includes('My rewards')) {
        const small = $('.quick-action-copy small', card);
        if (small) small.textContent = `${state.coins} coins to spend`;
      }
    });
  }

  function updateShop() {
    elements.shopItems.forEach(button => {
      const itemName = button.dataset.item;
      const cost = Number(button.dataset.cost);
      const owned = state.ownedItems.includes(itemName);
      button.disabled = owned || state.coins < cost;
      button.textContent = owned ? 'Owned' : state.coins < cost ? 'Need more' : 'Unlock';
      button.setAttribute('aria-label', owned ? `${itemName} owned` : `Unlock ${itemName} for ${cost} coins`);
    });
    updateCoinDisplay();
  }

  function handlePurchase(button) {
    const itemName = button.dataset.item;
    const cost = Number(button.dataset.cost);
    if (!itemName || !Number.isFinite(cost) || cost < 0) return;

    if (state.ownedItems.includes(itemName)) {
      showToast(`${itemName} is already in your collection.`);
      return;
    }
    if (state.coins < cost) {
      showToast(`You need ${cost - state.coins} more coins to unlock ${itemName}.`);
      return;
    }

    state.coins -= cost;
    state.ownedItems.push(itemName);
    saveState();
    updateShop();
    showToast(`${itemName} unlocked. It's now in your collection!`);
  }

  function updateObjectiveCard() {
    if (!elements.objectiveCard) return;
    const detail = $('small', elements.objectiveCard);
    const reward = $('.objective-reward', elements.objectiveCard);
    const progress = $('.objective-progress span', elements.objectiveCard);
    if (state.objectiveVerified) {
      if (detail) detail.textContent = 'Verified by your teacher · 100 Campus Coins awarded';
      if (progress) progress.style.width = '100%';
      if (reward) reward.textContent = 'AWARDED ✓';
      elements.objectiveCard.setAttribute('data-verified', 'true');
    } else {
      if (detail) detail.textContent = '65 of 100 completed · Awaiting next teacher check-in';
      if (progress) progress.style.width = '65%';
      if (reward) reward.textContent = '+100 🪙';
      elements.objectiveCard.removeAttribute('data-verified');
    }
  }

  function setAttendance(status) {
    if (!elements.attendanceCard) return;
    const isAbsent = status === 'absent';
    elements.attendanceCard.dataset.attendance = isAbsent ? 'absent' : 'present';
    const heading = $('strong', elements.attendanceCard);
    const description = $('p', elements.attendanceCard);
    const pill = $('.status-pill', elements.attendanceCard);

    if (heading) heading.textContent = isAbsent ? 'Classwork access is enabled' : 'You were marked present';
    if (description) {
      description.textContent = isAbsent
        ? 'Your teacher marked you absent for the Mathematics lesson on Monday. Shared classwork is available here.'
        : 'Your school attendance record shows you were present for this Mathematics lesson. The missed-classwork copy is not available.';
    }
    if (pill) {
      pill.textContent = isAbsent ? 'AVAILABLE' : 'LOCKED';
      pill.classList.toggle('status-available', isAbsent);
      pill.classList.toggle('status-muted', !isAbsent);
    }

    if (elements.classworkCard) {
      elements.classworkCard.hidden = !isAbsent;
      const openButton = $('[data-action="open-classwork"]', elements.classworkCard);
      if (openButton) openButton.disabled = !isAbsent;
    }
    if (elements.classworkNote) {
      elements.classworkNote.hidden = isAbsent;
      if (!isAbsent) {
        const note = $('p', elements.classworkNote);
        if (note) note.textContent = 'This item is hidden because your attendance record says you were present for the lesson. If the record is incorrect, contact your school office.';
      } else {
        const note = $('p', elements.classworkNote);
        if (note) note.textContent = 'Classwork is released to students marked absent for the relevant lesson. Attendance status is managed by the school.';
      }
    }
    if (elements.deskNavCount) {
      elements.deskNavCount.textContent = isAbsent ? '1' : '0';
      elements.deskNavCount.hidden = !isAbsent;
    }
  }

  function updateRoleDisplay() {
    if (state.teacherMode) {
      if (elements.profileName) elements.profileName.textContent = 'Campus Admin Demo';
      if (elements.profileRole) elements.profileRole.textContent = 'Teacher · Mathematics';
      if (elements.profileAvatar) elements.profileAvatar.textContent = '🧑🏻‍🏫';
      const playerSprite = $('.character-sprite', elements.player);
      const playerName = $('.character-name', elements.player);
      if (playerSprite) playerSprite.textContent = '🧑🏻‍🏫';
      if (playerName) playerName.textContent = 'Teacher (You)';
    } else {
      if (elements.profileName) elements.profileName.textContent = 'Alex Morgan';
      if (elements.profileRole) elements.profileRole.textContent = 'Student · Grade 8B';
      if (elements.profileAvatar) elements.profileAvatar.textContent = '🧑🏻‍🎓';
      const playerSprite = $('.character-sprite', elements.player);
      const playerName = $('.character-name', elements.player);
      if (playerSprite) playerSprite.textContent = '🧑🏻‍🎓';
      if (playerName) playerName.textContent = 'Alex (You)';
    }
  }

  function showProfileOptions() {
    const roleAction = {
      label: state.teacherMode ? 'Switch to student demo' : 'Switch to teacher demo',
      className: 'secondary-button',
      onClick: () => {
        state.teacherMode = !state.teacherMode;
        updateRoleDisplay();
        closeDialog(elements.detailDialog);
        showToast(state.teacherMode
          ? 'Teacher demo mode enabled. Verification controls are now available.'
          : 'Student demo mode restored.');
      },
    };

    const extraActions = [roleAction];
    if (state.teacherMode) {
      extraActions.push({
        label: 'Mark absent (demo)',
        className: 'secondary-button',
        onClick: () => {
          setAttendance('absent');
          closeDialog(elements.detailDialog);
          showToast('Demo attendance updated: absent. Classwork access is enabled.');
        },
      });
      extraActions.push({
        label: 'Mark present (demo)',
        className: 'secondary-button',
        onClick: () => {
          setAttendance('present');
          closeDialog(elements.detailDialog);
          showToast('Demo attendance updated: present. Missed classwork is now locked.');
        },
      });
    }

    showDetails('Profile & demo controls', [
      'This prototype uses a sample student account. Real school accounts must use school-approved sign-in and server-verified roles.',
      state.teacherMode
        ? 'Teacher demo mode is active. You can test teacher-only actions such as verifying a learning objective and changing sample attendance.'
        : 'Student demo mode is active. Switch to teacher demo to preview the teacher verification workflow.',
      'These demo controls are not a substitute for production authentication or attendance permissions.',
    ], { eyebrow: 'ACCOUNT', extraActions });
  }

  function getWorldPoint(event) {
    const rect = elements.world.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
    };
  }

  function clampPosition(position) {
    return {
      x: Math.min(WORLD_BOUNDS.maxX, Math.max(WORLD_BOUNDS.minX, position.x)),
      y: Math.min(WORLD_BOUNDS.maxY, Math.max(WORLD_BOUNDS.minY, position.y)),
    };
  }

  function applyPlayerPosition() {
    if (!elements.player) return;
    elements.player.style.left = `${playerPosition.x}%`;
    elements.player.style.top = `${playerPosition.y}%`;
    elements.player.setAttribute('aria-label', `Your character. Position ${Math.round(playerPosition.x)}, ${Math.round(playerPosition.y)}. Use arrow keys or W A S D to move.`);
    updateCoordinateLabel();
    updateTeacherProximity();
  }

  function updateCoordinateLabel() {
    if (!elements.coordinateLabel) return;
    const x = playerPosition.x;
    const y = playerPosition.y;
    let area = 'Central Courtyard';
    if (x < 30 && y < 40) area = 'Main Building';
    else if (x > 70 && y < 40) area = 'Library Walkway';
    else if (x < 31 && y > 62) area = 'Cafeteria';
    else if (x > 68 && y > 60) area = 'Science Garden';
    else if (x > 35 && x < 60 && y < 50) area = 'Sports Hall';
    else if (isTeacherNearby()) area = 'Near Ms. Lee';
    elements.coordinateLabel.textContent = `Position: ${area}`;
  }

  function distanceToTeacher() {
    if (!elements.world) return Number.POSITIVE_INFINITY;
    const rect = elements.world.getBoundingClientRect();
    const dx = ((playerPosition.x - teacherPosition.x) / 100) * rect.width;
    const dy = ((playerPosition.y - teacherPosition.y) / 100) * rect.height;
    return Math.hypot(dx, dy);
  }

  function isTeacherNearby() {
    return distanceToTeacher() <= TEACHER_PROXIMITY_PX;
  }

  function updateTeacherProximity() {
    const nearby = isTeacherNearby();
    if (elements.teacherButton) {
      elements.teacherButton.textContent = nearby ? 'You are nearby · Request a conversation' : 'Request a conversation';
      elements.teacherButton.classList.toggle('is-nearby', nearby);
      elements.teacherButton.setAttribute('aria-label', nearby
        ? 'You are close to Ms. Lee. Request a conversation.'
        : 'Move closer to Ms. Lee to request a conversation.');
    }
    if (elements.teacher) {
      elements.teacher.classList.toggle('is-nearby', nearby);
      const status = $('.character-status', elements.teacher);
      if (status) status.innerHTML = nearby ? '<span aria-hidden="true">●</span> Within reach' : '<span aria-hidden="true">●</span> Available';
    }
  }

  function cancelCurrentMovement() {
    if (moveFrame) {
      cancelAnimationFrame(moveFrame);
      moveFrame = 0;
    }
    if (movementCancel) {
      const resolveCancelledMove = movementCancel;
      movementCancel = null;
      resolveCancelledMove(false);
    }
  }

  function moveTo(destination, duration = 800) {
    if (!elements.world || !elements.player) return Promise.resolve(false);
    cancelCurrentMovement();
    const target = clampPosition(destination);
    const start = { ...playerPosition };
    const startTime = performance.now();
    const distance = Math.hypot(target.x - start.x, target.y - start.y);
    const runDuration = Math.max(260, Math.min(duration, 260 + distance * 25));

    return new Promise(resolve => {
      movementCancel = completed => resolve(Boolean(completed));
      const animate = now => {
        const progress = Math.min(1, (now - startTime) / runDuration);
        const eased = progress < 0.5
          ? 4 * progress * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 3) / 2;
        playerPosition = {
          x: start.x + (target.x - start.x) * eased,
          y: start.y + (target.y - start.y) * eased,
        };
        applyPlayerPosition();
        if (progress < 1) {
          moveFrame = requestAnimationFrame(animate);
        } else {
          moveFrame = 0;
          movementCancel = null;
          playerPosition = target;
          applyPlayerPosition();
          resolve(true);
        }
      };
      moveFrame = requestAnimationFrame(animate);
    });
  }

  function moveBy(dx, dy) {
    if (moveFrame) cancelCurrentMovement();
    playerPosition = clampPosition({ x: playerPosition.x + dx, y: playerPosition.y + dy });
    applyPlayerPosition();
  }

  function requestTeacherConversation() {
    if (!isTeacherNearby()) {
      showToast('Move closer to Ms. Lee on the campus map before requesting a conversation.');
      elements.world?.focus({ preventScroll: true });
      return;
    }
    if (elements.teacherFeedback) elements.teacherFeedback.textContent = '';
    openDialog(elements.teacherDialog);
  }

  function sendTeacherRequest() {
    const reason = $('#teacher-request-reason')?.selectedOptions[0]?.textContent || 'A question';
    if (elements.teacherFeedback) {
      elements.teacherFeedback.textContent = 'Request sent. Waiting for Ms. Lee to accept.';
    }
    showToast(`Help request sent to Ms. Lee: ${reason}.`);
    closeDialog(elements.teacherDialog);
    setView('messages');

    const conversation = $('[data-conversation="ms-lee"]');
    const preview = $('.conversation-copy > span', conversation || document);
    if (preview) preview.textContent = `Help request sent · ${reason}`;
  }

  function openBuilding(locationKey) {
    const location = locations[locationKey];
    if (!location) return;
    showDetails(location.name, [location.description, 'Select “Navigate here” to move your character to this part of campus.'], {
      eyebrow: 'CAMPUS LOCATION',
      action: {
        label: 'Navigate here',
        onClick: async () => {
          closeDialog(elements.detailDialog);
          setView('campus');
          const arrived = await moveTo(location.position, 900);
          if (arrived) showToast(`You arrived near ${location.name}.`);
        },
      },
    });
  }

  function openAssignment(kind, card) {
    const title = $('h3', card)?.textContent?.trim() || (kind === 'classwork' ? 'Missed classwork' : 'Assignment');
    const subject = $('.subject-tag', card)?.textContent?.trim() || 'SCHOOL WORK';
    const description = $('p', card)?.textContent?.trim() || 'Review the instructions from your teacher.';

    if (kind === 'classwork' && elements.attendanceCard?.dataset.attendance !== 'absent') {
      showToast('This classwork is available only when the school has marked you absent for that lesson.');
      return;
    }

    showDetails(title, [
      `${subject} · ${kind === 'classwork' ? 'Shared classwork' : 'Homework'}`,
      description,
      'This is a front-end preview. In a live school platform, the task file, submission box, deadline and teacher feedback would come from the school server.',
    ], {
      eyebrow: kind === 'classwork' ? 'MY DESK' : 'ASSIGNMENT DETAILS',
      action: {
        label: kind === 'classwork' ? 'Mark as submitted' : 'Submit for review',
        onClick: () => {
          closeDialog(elements.detailDialog);
          showToast('Submission recorded in this demo. No reward is issued until a teacher verifies the work.');
        },
      },
    });
  }

  function openNotice() {
    setView('notices');
    showDetails('Science fair registrations are open!', [
      'Students interested in participating should submit a team name to the activity coordinator by Friday.',
      'Posted by the School Activities Office · Today, 9:00 AM.',
      'This is a sample announcement. In a real deployment, school administrators and authorised teachers would publish notices.',
    ], { eyebrow: 'CAMPUS NOTICE' });
  }

  function openHomeworkFromAction(button) {
    const card = button.closest('.assignment-card');
    if (!card) return;
    openAssignment('homework', card);
  }

  function openClassworkFromAction(button) {
    const card = button.closest('.assignment-card');
    if (!card) return;
    openAssignment('classwork', card);
  }

  function cycleAssignmentFilter(button) {
    assignmentFilterIndex = (assignmentFilterIndex + 1) % assignmentFilters.length;
    const filter = assignmentFilters[assignmentFilterIndex];
    button.textContent = `${filter}⌄`;
    const cards = $$('.assignment-list > .assignment-card');
    cards.forEach(card => {
      const subject = $('.subject-tag', card)?.textContent?.trim().toLowerCase() || '';
      card.hidden = filter !== 'All subjects' && !subject.includes(filter.toLowerCase());
    });
    showToast(filter === 'All subjects' ? 'Showing all assignments.' : `Showing ${filter} assignments.`);
  }

  function showObjectiveDetails() {
    if (state.objectiveVerified) {
      showDetails('Maths practice streak', [
        'This objective has already been verified in the demo.',
        '100 Campus Coins were awarded once. The reward cannot be claimed again.',
      ], { eyebrow: 'LEARNING OBJECTIVE' });
      return;
    }

    const paragraphs = [
      'Goal: complete 100 mathematics practice problems. Current sample progress: 65 of 100.',
      'The student can view progress, but only an authorised teacher can verify completion and award the 100 Campus Coins.',
    ];
    const options = { eyebrow: 'LEARNING OBJECTIVE' };
    if (state.teacherMode) {
      options.action = {
        label: 'Verify objective & award 100 coins',
        onClick: () => {
          if (state.objectiveVerified) return;
          state.objectiveVerified = true;
          state.coins += 100;
          saveState();
          updateObjectiveCard();
          updateShop();
          closeDialog(elements.detailDialog);
          showToast('Objective verified. 100 Campus Coins awarded to Alex.');
        },
      };
    }
    showDetails('Maths practice streak', paragraphs, options);
  }

  function showMessagesConversation() {
    showDetails('Ms. Lee · Mathematics', [
      'Office hours are open for academic questions. Your request must be accepted by the teacher before a live conversation begins.',
      'This demo does not send messages or connect to a real teacher account.',
      'In production, conversations should be logged, school-managed and governed by the school’s communication policy.',
    ], { eyebrow: 'SCHOOL-MANAGED MESSAGES' });
  }

  function applyZoom() {
    if (!elements.world) return;
    elements.world.style.setProperty('--campus-zoom', String(zoom));
    Array.from(elements.world.children).forEach(child => {
      if (child.classList.contains('world-grid')) return;
      child.style.scale = String(zoom);
    });
    if (elements.zoomLabel) elements.zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
    const zoomOut = $('#zoom-out-button');
    const zoomIn = $('#zoom-in-button');
    if (zoomOut) zoomOut.disabled = zoom <= 0.85;
    if (zoomIn) zoomIn.disabled = zoom >= 1.2;
  }

  function setFullscreenFocus(active) {
    if (!elements.gameFrame) return;
    elements.gameFrame.classList.toggle('is-focused', active);
    document.body.style.overflow = active ? 'hidden' : '';
    $('#fullscreen-button')?.setAttribute('aria-pressed', String(active));
  }

  async function runCampusTour() {
    if (tourRunning) return;
    tourRunning = true;
    setView('campus');
    const stops = [
      { name: 'Main Building', position: { x: 24, y: 36 } },
      { name: 'Library', position: { x: 76, y: 34 } },
      { name: 'Sports Hall', position: { x: 48, y: 45 } },
      { name: 'Cafeteria', position: { x: 24, y: 68 } },
    ];
    showToast('Campus tour started. Your character will visit four key areas.');
    for (const stop of stops) {
      if (!tourRunning) break;
      const arrived = await moveTo(stop.position, 760);
      if (!arrived || !tourRunning) break;
      showToast(`Tour stop: ${stop.name}.` , 1600);
      await new Promise(resolve => window.setTimeout(resolve, 450));
    }
    tourRunning = false;
    showToast('Campus tour complete. Explore the rest of the map at your own pace.');
  }

  function navigateToDesk() {
    setView('campus');
    showToast('Heading to your assigned desk, Room 204.');
    moveTo({ x: 68, y: 72 }, 950).then(arrived => {
      if (arrived) showToast('You have reached the Room 204 desk marker.');
    });
  }

  function handleAction(button) {
    const action = button.dataset.action;
    switch (action) {
      case 'open-homework':
        openHomeworkFromAction(button);
        break;
      case 'open-classwork':
        openClassworkFromAction(button);
        break;
      case 'filter-assignments':
        cycleAssignmentFilter(button);
        break;
      default:
        break;
    }
  }

  // Sidebar navigation and all in-page navigation links.
  elements.navItems.forEach(item => {
    item.addEventListener('click', () => setView(item.dataset.view));
  });

  $$('[data-view-link]').forEach(link => {
    link.addEventListener('click', () => setView(link.dataset.viewLink));
  });

  // Map movement: WASD / arrow keys, or click a clear patch of ground.
  document.addEventListener('keydown', event => {
    const target = event.target;
    const typing = target instanceof HTMLElement && (
      target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
    );
    if (typing) return;

    if (event.key === 'Escape' && elements.gameFrame?.classList.contains('is-focused')) {
      setFullscreenFocus(false);
    }
    if (elements.teacherDialog?.open || elements.detailDialog?.open) return;

    if (!$('#view-campus')?.classList.contains('is-visible')) return;
    const key = event.key.toLowerCase();
    const step = event.shiftKey ? 3.3 : 2.1;
    const moves = {
      arrowup: [0, -step], w: [0, -step],
      arrowdown: [0, step], s: [0, step],
      arrowleft: [-step, 0], a: [-step, 0],
      arrowright: [step, 0], d: [step, 0],
    };
    if (moves[key]) {
      event.preventDefault();
      tourRunning = false;
      moveBy(moves[key][0], moves[key][1]);
    }
  });

  elements.world?.addEventListener('click', event => {
    const interactive = event.target.closest('button, .movement-hint');
    if (interactive) return;
    const point = getWorldPoint(event);
    tourRunning = false;
    moveTo(point, 650);
  });

  elements.player?.addEventListener('click', () => {
    showToast('That is your character. Use WASD, arrow keys or click the map to move.');
    elements.world?.focus({ preventScroll: true });
  });

  elements.teacher?.addEventListener('click', () => {
    if (isTeacherNearby()) {
      requestTeacherConversation();
      return;
    }
    showToast('Walking closer to Ms. Lee. You can request a conversation once you are within reach.');
    moveTo({ x: teacherPosition.x - 6, y: teacherPosition.y + 7 }, 900);
  });

  $$('[data-location]').forEach(button => {
    button.addEventListener('click', () => openBuilding(button.dataset.location));
  });

  elements.teacherButton?.addEventListener('click', requestTeacherConversation);
  $('#send-teacher-request-button')?.addEventListener('click', sendTeacherRequest);
  $('#map-help-button')?.addEventListener('click', () => {
    showDetails('How to move around campus', [
      'Use W, A, S, D or the arrow keys to move your character around the campus.',
      'You can also click an open patch of the map to walk there. Click a building to see its details and navigation option.',
      'Move close to Ms. Lee before requesting a conversation. Your teacher must accept the request before a conversation starts.',
      'Tip: hold Shift while using a movement key for a faster step.',
    ], { eyebrow: 'MOVEMENT GUIDE' });
  });

  $('#my-location-button')?.addEventListener('click', navigateToDesk);
  $('#navigate-class-button')?.addEventListener('click', navigateToDesk);
  $('#campus-tour-button')?.addEventListener('click', runCampusTour);
  $('#read-notice-button')?.addEventListener('click', openNotice);
  $('#notifications-button')?.addEventListener('click', () => {
    showDetails('Notifications', [
      'Science fair registrations are open. Submit your team name by Friday.',
      'Mathematics homework: Algebra practice set is due tomorrow.',
      'Your school network is connected. You are viewing sample notifications.',
    ], { eyebrow: 'RECENT UPDATES' });
  });
  $('#profile-button')?.addEventListener('click', showProfileOptions);

  $('#zoom-in-button')?.addEventListener('click', () => {
    zoom = Math.min(1.2, Math.round((zoom + 0.05) * 100) / 100);
    applyZoom();
  });
  $('#zoom-out-button')?.addEventListener('click', () => {
    zoom = Math.max(0.85, Math.round((zoom - 0.05) * 100) / 100);
    applyZoom();
  });
  $('#fullscreen-button')?.addEventListener('click', () => {
    setFullscreenFocus(!elements.gameFrame.classList.contains('is-focused'));
  });

  // Assignment actions, store purchases and teacher-only objective verification.
  $$('[data-action]').forEach(button => button.addEventListener('click', () => handleAction(button)));
  elements.shopItems.forEach(button => button.addEventListener('click', () => handlePurchase(button)));
  elements.objectiveCard?.addEventListener('click', event => {
    if (event.target.closest('button')) return;
    showObjectiveDetails();
  });
  elements.objectiveCard?.setAttribute('tabindex', '0');
  elements.objectiveCard?.setAttribute('role', 'button');
  elements.objectiveCard?.setAttribute('aria-label', 'View Maths practice streak objective');
  elements.objectiveCard?.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      showObjectiveDetails();
    }
  });

  $('[data-conversation="ms-lee"]')?.addEventListener('click', showMessagesConversation);

  // Social hour remains disabled until enabled by a school. Students cannot turn it on.
  $('.social-locked-card')?.addEventListener('click', () => {
    showToast('Social hour is disabled by the school administrator in this demo.');
  });

  // Allow clicking the dimmed backdrop to close native dialogs.
  [elements.teacherDialog, elements.detailDialog].filter(Boolean).forEach(dialog => {
    dialog.addEventListener('click', event => {
      if (event.target === dialog) closeDialog(dialog);
    });
  });

  // Initial state.
  const attendance = elements.attendanceCard?.dataset.attendance === 'present' ? 'present' : 'absent';
  setAttendance(attendance);
  updateRoleDisplay();
  updateShop();
  updateObjectiveCard();
  applyPlayerPosition();
  applyZoom();
})();
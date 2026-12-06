# Graph Report - Blog-acrux-  (2026-12-06)

## Corpus Check
- 171 files · ~76,651 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: .example 1, (none) 1, .lock 1)

## Summary
- 1028 nodes · 2484 edges · 57 communities (43 shown, 14 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 16 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `4e770497`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- getPublicImageUrl
- RobotsManager
- package.json
- admin-gate.tsx
- deploy-pages.yml
- robots-manager.tsx
- publicPageMetadata
- database.ts
- admin-users/index.ts
- compilerOptions
- admin-gate.tsx
- content-notification-mail/handler.ts
- ACRUX ROBOCEP — site oficial
- postcss.config.mjs
- AGENTS.md
- focusAdminEditor
- quality
- blog-index.tsx
- admin-gate.tsx
- 20260904000000_initial_acrux_schema.sql
- competitions-index.tsx
- about-content-view.tsx
- notifications-manager.tsx
- 20261004031230_owner_content_notifications.sql
- deno.json
- functions/README.md
- public-metadata.ts
- site-logo.tsx
- next
- createSupabaseBrowserClient
- SiteLogo
- gallery-manager.tsx
- getSupabasePublicConfig
- blog-manager.tsx
- password-recovery-form.tsx
- team-manager.tsx
- admin-section.tsx
- dependencies
- activate-account-form.tsx
- contact-page.tsx
- seasons-index.tsx
- eslint.config.mjs
- scripts
- react
- save-post.test.sql
- Notificações privadas de conteúdo
- content-notification-mail/deno.json

## God Nodes (most connected - your core abstractions)
1. `createSupabaseBrowserClient()` - 124 edges
2. `react` - 59 edges
3. `next` - 50 edges
4. `getPublicImageUrl()` - 36 edges
5. `ArrowLink()` - 30 edges
6. `Database` - 29 edges
7. `AdminWorkspace()` - 29 edges
8. `slugify()` - 26 edges
9. `ProjectsManager()` - 26 edges
10. `RobotsManager()` - 25 edges

## Surprising Connections (you probably didn't know these)
- `Comportamento corrigido` --references--> `ScrollReveal()`  [INFERRED]
  docs/audit-remediation.md → src/components/animations/scroll-reveal.tsx
- `setup()` --calls--> `createHandler()`  [EXTRACTED]
  tests/content-notification-mail.test.mjs → supabase/functions/content-notification-mail/handler.ts
- `notificationChangeDescription()` --calls--> `describeNotificationChange()`  [EXTRACTED]
  src/features/admin/notification-model.ts → supabase/functions/_shared/notification-descriptions.ts
- `notificationSummary()` --calls--> `notificationOverview()`  [EXTRACTED]
  src/features/admin/notification-model.ts → supabase/functions/_shared/notification-descriptions.ts
- `draft()` --calls--> `emptyCompetitionDraft()`  [EXTRACTED]
  tests/competition-form.test.mjs → src/features/admin/competition-form-model.ts

## Import Cycles
- None detected.

## Communities (57 total, 14 thin omitted)

### Community 0 - "getPublicImageUrl"
Cohesion: 0.07
Nodes (50): metadata, TeamPage(), GalleryPage(), metadata, Home(), metadata, ArrowLink(), PlaceholderMedia() (+42 more)

### Community 1 - "RobotsManager"
Cohesion: 0.27
Nodes (8): uploadImages(), chooseFile(), RobotsManager(), chooseFile(), load(), select(), uploadPublicImage(), validateImageFile()

### Community 2 - "package.json"
Cohesion: 0.13
Nodes (20): devDependencies, eslint@^9.34.0, eslint-config-next@^15.5.4, tailwindcss@^4.1.12, @tailwindcss/postcss@^4.1.12, @types/node@^22.18.0, @types/react@^19.1.11, @types/react-dom@^19.1.7 (+12 more)

### Community 3 - "admin-gate.tsx"
Cohesion: 0.39
Nodes (6): AdminGate(), verifyAccess(), AdminGateProps, AdminLoadingState(), isAdminRole(), AdminSetupNotice()

### Community 4 - "deploy-pages.yml"
Cohesion: 0.06
Nodes (35): env, runs-on, steps, concurrency, cancel-in-progress, group, environment, needs (+27 more)

### Community 5 - "robots-manager.tsx"
Cohesion: 0.09
Nodes (37): metadata, RobotsPage(), CompetitionForm(), CompetitionFormProps, CompetitionDraft, competitionError(), CompetitionRow, competitionToDraft() (+29 more)

### Community 6 - "publicPageMetadata"
Cohesion: 0.09
Nodes (23): BlogPostPage(), BlogPostPageProps, dynamicParams, generateMetadata(), CompetitionDetailPage(), CompetitionDetailPageProps, dynamicParams, generateMetadata() (+15 more)

### Community 7 - "database.ts"
Cohesion: 0.09
Nodes (34): metadata, ProjectsPage(), PhotoPreview(), ProjectContentEditor(), addPhotos(), Props, emptyProject(), insertProjectPhotos() (+26 more)

### Community 8 - "admin-users/index.ts"
Cohesion: 0.08
Nodes (9): Account, createHandler(), Profile, Role, roles, UserService, options, row (+1 more)

### Community 9 - "compilerOptions"
Cohesion: 0.10
Nodes (20): compilerOptions, allowImportingTsExtensions, allowJs, baseUrl, esModuleInterop, incremental, isolatedModules, jsx (+12 more)

### Community 10 - "admin-gate.tsx"
Cohesion: 0.10
Nodes (25): PostDraft, roleLabels, UserAccessForm(), userField, ManagedUser, usersRequest(), UsersResponse, UsersManager() (+17 more)

### Community 11 - "content-notification-mail/handler.ts"
Cohesion: 0.06
Nodes (44): actionText(), bounded(), createHandler(), sendMail(), dateText(), Dependencies, errorMessages, escapeHtml() (+36 more)

### Community 12 - "ACRUX ROBOCEP — site oficial"
Cohesion: 0.18
Nodes (10): ACRUX ROBOCEP — site oficial, Configuração local, Contato e apoio, Conteúdo pendente, Cruzeiro do Sul na página inicial, Estrutura principal, Logo, Publicação no GitHub Pages e página 404 (+2 more)

### Community 16 - "focusAdminEditor"
Cohesion: 0.38
Nodes (7): fromRow(), SeasonsManager(), remove(), save(), select(), selectMember(), focusAdminEditor()

### Community 17 - "quality"
Cohesion: 0.10
Nodes (20): jobs, quality, name, permissions, contents, branches, branches, name (+12 more)

### Community 18 - "blog-index.tsx"
Cohesion: 0.18
Nodes (14): BlogPage(), metadata, BlogIndex(), closePost(), copyPostLink(), loadPosts(), openPost(), updatePostUrl() (+6 more)

### Community 20 - "admin-gate.tsx"
Cohesion: 0.23
Nodes (10): AdminPage(), metadata, AdminDashboard(), AdminDashboardContent(), signOut(), dashboardCards, AdminRole, AdminNavigation() (+2 more)

### Community 21 - "20260904000000_initial_acrux_schema.sql"
Cohesion: 0.06
Nodes (51): achievements_set_updated_at, competitions_public_index, competitions_set_updated_at, galleries_public_index, galleries_set_updated_at, on_auth_user_created, posts_public_index, posts_set_updated_at (+43 more)

### Community 22 - "competitions-index.tsx"
Cohesion: 0.29
Nodes (8): CompetitionsPage(), metadata, Competition, CompetitionDate(), CompetitionsIndex(), loadCompetitions(), dateFormatter, normalizeSearch()

### Community 23 - "about-content-view.tsx"
Cohesion: 0.09
Nodes (25): gsap, metadata, NotFound(), AboutPage(), metadata, animateAcruxConstellation(), NotFoundLogo(), AboutContentView() (+17 more)

### Community 24 - "notifications-manager.tsx"
Cohesion: 0.13
Nodes (35): mailRequest(), NotificationEmailSettings(), save(), saveOpening(), sendTest(), refreshContentNotificationStatus(), useContentNotificationStatus(), checkStatus() (+27 more)

### Community 25 - "20261004031230_owner_content_notifications.sql"
Cohesion: 0.06
Nodes (28): public.categories, public.post_categories, about_page_set_updated_at, public.about_page, public.save_post(), content_notification_outbox_ready_idx, content_notifications_recipient_cursor_idx, private.claim_content_notification_emails() (+20 more)

### Community 26 - "deno.json"
Cohesion: 0.50
Nodes (3): compilerOptions, strict, imports

### Community 30 - "public-metadata.ts"
Cohesion: 0.29
Nodes (7): dynamic, robots(), dynamic, sitemap(), siteConfig, PublicPageMetadataOptions, publicUrl()

### Community 31 - "site-logo.tsx"
Cohesion: 0.17
Nodes (11): Banco e publicação, Comportamento corrigido, Correções da auditoria de 2 de outubro de 2026, Verificação, motion, ScrollReveal(), ScrollRevealProps, ArrowLinkProps (+3 more)

### Community 32 - "next"
Cohesion: 0.29
Nodes (7): nextConfig, next, AdminLoginPage(), metadata, LoginErrorNotice(), LoginForm(), handleSubmit()

### Community 33 - "createSupabaseBrowserClient"
Cohesion: 0.11
Nodes (25): Album, CompetitionRelations(), changeRelation(), loadRelations(), CompetitionRelationsProps, Member, Album, Member (+17 more)

### Community 35 - "SiteLogo"
Cohesion: 0.21
Nodes (10): metadata, RootLayout(), RootLayoutProps, siteUrl, viewport, Footer(), Header(), SiteLogo() (+2 more)

### Community 36 - "gallery-manager.tsx"
Cohesion: 0.14
Nodes (19): useAdminConfirm(), emptyDraft, GalleryDraft, GalleryImageEditor(), deleteImage(), saveImage(), GalleryImageRow, GalleryManager() (+11 more)

### Community 37 - "getSupabasePublicConfig"
Cohesion: 0.24
Nodes (9): @supabase/ssr, AdminAccess, getAdminAccess(), requireAdminAccess(), createSupabaseAdminClient(), getSupabasePublicConfig(), SupabasePublicConfig, updateSupabaseSession() (+1 more)

### Community 38 - "blog-manager.tsx"
Cohesion: 0.13
Nodes (21): BlogManager(), createCategory(), deletePost(), savePost(), selectDraft(), updateTitle(), BlogManagerProps, CategoryRow (+13 more)

### Community 39 - "password-recovery-form.tsx"
Cohesion: 0.43
Nodes (5): metadata, PasswordRecoveryPage(), getActivationUrl(), PasswordRecoveryForm(), handleSubmit()

### Community 40 - "team-manager.tsx"
Cohesion: 0.20
Nodes (12): AdminConfirmationProvider(), AskConfirmation, ConfirmationContext, ConfirmationOptions, AdminDraftProtectionProvider(), ConfirmationDialog(), ConfirmationRequest, emptyDraft (+4 more)

### Community 41 - "admin-section.tsx"
Cohesion: 0.14
Nodes (16): AdminSectionPage(), AdminSectionPageProps, dynamicParams, metadata, sections, AdminSection(), AdminSectionContent(), AdminSectionProps (+8 more)

### Community 43 - "dependencies"
Cohesion: 0.20
Nodes (10): dependencies, gsap@^3.13.0, motion@^12.23.24, next@^15.5.4, react@^19.1.1, react-dom@^19.1.1, @supabase/ssr@^0.7.0, @supabase/supabase-js@^2.57.0 (+2 more)

### Community 44 - "activate-account-form.tsx"
Cohesion: 0.29
Nodes (5): ActivateAccountPage(), metadata, ActivateAccountForm(), ActivationState, createActivationClient()

### Community 45 - "contact-page.tsx"
Cohesion: 0.18
Nodes (16): metadata, Page(), ExternalLinkIcon(), ContactAction, ContactTopic, emailContactHref(), primaryContactAction(), publicContact (+8 more)

### Community 46 - "seasons-index.tsx"
Cohesion: 0.31
Nodes (7): metadata, SeasonsPage(), addCounts(), Count, Counts, Season, SeasonsIndex()

### Community 47 - "eslint.config.mjs"
Cohesion: 0.29
Nodes (4): compat, eslintConfig, @eslint/eslintrc@^3.3.1, @eslint/eslintrc

### Community 48 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, lint, start, typecheck

### Community 50 - "react"
Cohesion: 0.13
Nodes (23): react, AskConfirmation, DraftProtection, DraftProtectionContext, ProtectionContext, useAdminDraftProtection(), useAdminNavigationProtection(), AdminSession (+15 more)

### Community 62 - "Notificações privadas de conteúdo"
Cohesion: 0.50
Nodes (3): Implantação, Notificações privadas de conteúdo, Validação

### Community 63 - "content-notification-mail/deno.json"
Cohesion: 0.50
Nodes (3): compilerOptions, strict, imports

## Knowledge Gaps
- **14 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createSupabaseBrowserClient()` connect `createSupabaseBrowserClient` to `getPublicImageUrl`, `RobotsManager`, `admin-gate.tsx`, `robots-manager.tsx`, `database.ts`, `admin-gate.tsx`, `focusAdminEditor`, `blog-index.tsx`, `admin-gate.tsx`, `competitions-index.tsx`, `about-content-view.tsx`, `notifications-manager.tsx`, `next`, `gallery-manager.tsx`, `getSupabasePublicConfig`, `blog-manager.tsx`, `password-recovery-form.tsx`, `team-manager.tsx`, `admin-section.tsx`, `seasons-index.tsx`, `react`?**
  _High betweenness centrality (0.117) - this node is a cross-community bridge._
- **Should `getPublicImageUrl` be split into smaller, more focused modules?**
  _Cohesion score 0.06542443064182195 - nodes in this community are weakly interconnected._
- **Why does `next` connect `next` to `getPublicImageUrl`, `package.json`, `admin-gate.tsx`, `robots-manager.tsx`, `publicPageMetadata`, `database.ts`, `blog-index.tsx`, `admin-gate.tsx`, `about-content-view.tsx`, `public-metadata.ts`, `site-logo.tsx`, `createSupabaseBrowserClient`, `SiteLogo`, `getSupabasePublicConfig`, `blog-manager.tsx`, `password-recovery-form.tsx`, `admin-section.tsx`, `dependencies`, `activate-account-form.tsx`, `contact-page.tsx`, `react`?**
  _High betweenness centrality (0.111) - this node is a cross-community bridge._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `getPublicImageUrl`, `package.json`, `admin-gate.tsx`, `robots-manager.tsx`, `publicPageMetadata`, `database.ts`, `admin-gate.tsx`, `blog-index.tsx`, `admin-gate.tsx`, `competitions-index.tsx`, `about-content-view.tsx`, `notifications-manager.tsx`, `site-logo.tsx`, `next`, `createSupabaseBrowserClient`, `SiteLogo`, `gallery-manager.tsx`, `blog-manager.tsx`, `password-recovery-form.tsx`, `team-manager.tsx`, `admin-section.tsx`, `dependencies`, `activate-account-form.tsx`, `seasons-index.tsx`?**
  _High betweenness centrality (0.109) - this node is a cross-community bridge._
- **Should `deploy-pages.yml` be split into smaller, more focused modules?**
  _Cohesion score 0.05873015873015873 - nodes in this community are weakly interconnected._
- **Should `robots-manager.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.08816326530612245 - nodes in this community are weakly interconnected._
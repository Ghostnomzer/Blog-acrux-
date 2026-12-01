"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { AdminGate, type AdminSession } from "@/components/admin/admin-gate";
import { AdminConfirmationProvider } from "@/components/admin/admin-confirmation-provider";
import { ArrowLink } from "@/components/ui/arrow-link";
import { BlogManager } from "@/features/admin/blog-manager";
import { CompetitionsManager } from "@/features/admin/competitions-manager";
import { GalleryManager } from "@/features/admin/gallery-manager";
import { TeamManager } from "@/features/admin/team-manager";
import { RobotsManager } from "@/features/admin/robots-manager";
import { ProjectsManager } from "@/features/admin/projects-manager";
import { UsersManager } from "@/features/admin/users-manager";
import { SponsorsManager } from "@/features/admin/sponsors-manager";
import { SeasonsManager } from "@/features/admin/seasons-manager";
import { AboutManager } from "@/features/admin/about-manager";
import { NotificationsManager } from "@/features/admin/notifications-manager";

interface AdminSectionProps {
  section: string;
}

const copy: Record<string, { title: string; description: string }> = {
  sobre: { title: "Editar página Sobre", description: "Apresentação, missão, trajetória e parcerias da ACRUX." },
  blog: { title: "Gerenciar blog", description: "A edição de postagens, categorias, tags, capas e status será conectada ao Supabase nesta área." },
  equipe: { title: "Gerenciar equipe", description: "Perfis, fotos, áreas, funções e ordem de exibição serão administrados aqui." },
  robos: { title: "Gerenciar robôs", description: "Robôs, mecanismos, componentes, temporadas e galerias serão administrados aqui." },
  projetos: { title: "Gerenciar projetos", description: "Projetos, categorias e conteúdos relacionados serão administrados aqui." },
  competicoes: { title: "Gerenciar competições", description: "Eventos, resultados, premiações, relatos e participantes serão administrados aqui." },
  galeria: { title: "Gerenciar galeria", description: "Álbuns, imagens, textos alternativos e conteúdo visual serão administrados aqui." },
  temporadas: { title: "Gerenciar temporadas", description: "A organização cronológica de conteúdos da ACRUX será administrada aqui." },
  patrocinadores: { title: "Gerenciar patrocinadores", description: "Parceiros confirmados, logotipos e links oficiais serão administrados aqui." },
  usuarios: { title: "Gerenciar usuários", description: "Somente administradores poderão conceder ou revisar acessos autorizados." },
  notificacoes: { title: "Suas notificações", description: "Histórico privado das mudanças de conteúdo e seus responsáveis." },
};

export function AdminSection({ section }: AdminSectionProps) {
  return <AdminGate>{(session) => <AdminConfirmationProvider key={section}><AdminSectionContent section={section} session={session} /></AdminConfirmationProvider>}</AdminGate>;
}

function AdminSectionContent({ section, session }: AdminSectionProps & { session: AdminSession }) {
  const router = useRouter();
  const content = copy[section] ?? { title: "Área administrativa", description: "Seção em preparação." };
  const canAccess = section !== "usuarios" || session.role === "admin";

  useEffect(() => {
    if (!canAccess) {
      router.replace("/admin");
    }
  }, [canAccess, router]);

  if (!canAccess) {
    return (
      <main className="admin-workspace section pt-24 sm:pt-34" aria-live="polite">
        <div className="shell max-w-3xl">
          <p className="eyebrow">Área administrativa</p>
          <div className="glass-panel mt-6 rounded-2xl p-4 sm:rounded-3xl sm:p-8">
            <p className="text-base leading-7 text-acrux-muted">Redirecionando para a área permitida…</p>
          </div>
        </div>
      </main>
    );
  }

  if (section === "blog") {
    return <BlogManager session={session} />;
  }

  if (section === "notificacoes") {
    return <NotificationsManager session={session} />;
  }

  if (section === "sobre") {
    return <AboutManager session={session} />;
  }

  if (section === "equipe") {
    return <TeamManager session={session} />;
  }

  if (section === "galeria") {
    return <GalleryManager session={session} />;
  }

  if (section === "competicoes") {
    return <CompetitionsManager session={session} />;
  }

  if (section === "robos") {
    return <RobotsManager session={session} />;
  }

  if (section === "projetos") {
    return <ProjectsManager session={session} />;
  }

  if (section === "usuarios") {
    return <UsersManager session={session} />;
  }

  if (section === "patrocinadores") {
    return <SponsorsManager session={session} />;
  }

  if (section === "temporadas") {
    return <SeasonsManager session={session} />;
  }

  return (
    <main className="admin-workspace section pt-24 sm:pt-34">
      <div className="shell max-w-4xl">
        <p className="eyebrow">Administração</p>
        <h1 className="display-heading mt-5">{content.title}</h1>
        <div className="glass-panel panel-grid mt-8 rounded-3xl p-6 sm:p-8">
          <p className="body-copy">{content.description}</p>
          <p className="mt-5 text-sm leading-6 text-acrux-muted">A estrutura de acesso já está protegida por autenticação e papéis; os formulários de gestão serão implementados após a conexão do banco de dados.</p>
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          <ArrowLink href="/admin" variant="secondary">Voltar ao dashboard</ArrowLink>
          <Link className="button-secondary" href="/">Ver site público</Link>
        </div>
      </div>
    </main>
  );
}

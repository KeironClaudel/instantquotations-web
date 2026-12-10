type SectionHeaderProps = {
  title: string;
  description?: string;
};

export function SectionHeader({ title, description }: SectionHeaderProps) {
  return (
    <div className="workspace-page-title">
      <h1 className="app-page-title">{title}</h1>
      {description ? (
        <p className="app-page-copy">{description}</p>
      ) : null}
    </div>
  );
}

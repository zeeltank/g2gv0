/**
 * Support Projects: the screens of Support → Support Projects, and the two hosts of the shared Gantt on Task Management's own screens.
 *
 * Screens that live elsewhere import the piece they need by its own file (so the Projects screen does not load the list or the panel); this barrel is for readers and for tests.
 */
export { SupportProjectsListView } from './support-projects-list-view'
export { SupportProjectDetailView } from './support-project-detail-view'
export { SupportProjectDetailRoute } from './support-project-detail-route'
export { NewSupportProjectPanel } from './new-support-project-panel'
export { CustomerImplementations } from './customer-implementations'
export { MainProjectTimeline } from './main-project-timeline'
export { DependenciesTimeline } from './dependencies-timeline'

import {
  bindTally, renderTally,
  bindAggregationLab, bindAttentionVisualizer, bindCollectionPlayground, bindEmbeddingExplorer, bindGithubFlowSimulator,
  bindLoopSimulator, bindReflection, bindTemperatureLab, bindTokenExplorer, bindVariableTracer,
  renderAggregationLab, renderAttentionVisualizer, renderCollectionPlayground, renderEmbeddingExplorer, renderGithubFlowSimulator,
  renderLoopSimulator, renderReflection, renderTemperatureLab, renderTokenExplorer, renderVariableTracer
} from './daily-widgets.mjs';

export const WIDGET_REGISTRY = Object.freeze({
  'order-tally': Object.freeze({title: 'Count one drink at a time', render: renderTally, bind: bindTally}),
  'variable-tracer': Object.freeze({title: 'Change a value', render: renderVariableTracer, bind: bindVariableTracer}),
  'loop-simulator': Object.freeze({title: 'Step through a loop', render: renderLoopSimulator, bind: bindLoopSimulator}),
  'collection-playground': Object.freeze({title: 'Choose a collection', render: renderCollectionPlayground, bind: bindCollectionPlayground}),
  'token-explorer': Object.freeze({title: 'Text becomes manageable pieces', render: renderTokenExplorer, bind: bindTokenExplorer}),
  'temperature-lab': Object.freeze({title: 'Adjust temperature', render: renderTemperatureLab, bind: bindTemperatureLab}),
  'embedding-explorer': Object.freeze({title: 'Compare meaning', render: renderEmbeddingExplorer, bind: bindEmbeddingExplorer}),
  'attention-visualizer': Object.freeze({title: 'Explore attention', render: renderAttentionVisualizer, bind: bindAttentionVisualizer}),
  'aggregation-lab': Object.freeze({title: 'Aggregate client updates', render: renderAggregationLab, bind: bindAggregationLab}),
  'github-flow-simulator': Object.freeze({title: 'Practice GitHub Flow', render: renderGithubFlowSimulator, bind: bindGithubFlowSimulator}),
  reflection: Object.freeze({title: 'Explain it in your own words', render: renderReflection, bind: bindReflection})
});

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function validateWidgetConfig(widgetId, config = {}) {
  if (typeof widgetId !== 'string' || !Object.hasOwn(WIDGET_REGISTRY, widgetId)) {
    throw new Error(`Unknown widget ID: ${String(widgetId)}`);
  }
  if (!isPlainObject(config)) throw new TypeError(`Configuration for ${widgetId} must be an object.`);
  const unsupported = Object.keys(config).filter(key => key !== 'task');
  if (unsupported.length) throw new Error(`Unsupported ${widgetId} configuration: ${unsupported.join(', ')}.`);
  if (config.task !== undefined && (typeof config.task !== 'string' || !config.task.trim() || config.task.length > 1200)) {
    throw new TypeError(`The task for ${widgetId} must be a non-empty string of at most 1,200 characters.`);
  }
  return config.task === undefined ? {} : {task: config.task.trim()};
}

function lessonTopic(item, graph) {
  return (graph?.nodes || []).find(node =>
    node.id === item.topic || node.id === item.concept || (node.lessons || []).includes(item.id)
  );
}

export function resolveWidget(item, graph = {}, studio = {}) {
  if (!isPlainObject(item) || typeof item.id !== 'string') throw new TypeError('A lesson with an ID is required to resolve its activity.');
  const node = lessonTopic(item, graph);
  const concept = (studio.concepts || []).find(candidate => candidate.id === item.concept);
  const assigned = item.widgetId !== undefined ? item.widgetId : node?.widgetId || concept?.widgetId || 'reflection';
  const widgetId = assigned;
  const task = item.objective || node?.outcome || concept?.prove || node?.summary ||
    item.summary || item.text || item.title || `Explain the main idea of ${item.id}.`;
  const assignedConfig = item.widgetConfig !== undefined ? item.widgetConfig :
    node?.widgetConfig !== undefined ? node.widgetConfig : concept?.widgetConfig;
  const config = assignedConfig === undefined
    ? validateWidgetConfig(widgetId, {task})
    : isPlainObject(assignedConfig)
      ? validateWidgetConfig(widgetId, {
        ...assignedConfig,
        task: Object.hasOwn(assignedConfig, 'task') ? assignedConfig.task : task
      })
      : validateWidgetConfig(widgetId, assignedConfig);
  return {id: widgetId, title: WIDGET_REGISTRY[widgetId].title, config};
}

export function renderWidget(item, graph = {}, studio = {}) {
  const activity = resolveWidget(item, graph, studio);
  return {...activity, markup: WIDGET_REGISTRY[activity.id].render(activity.config)};
}

export function bindWidget(root, widgetId) {
  if (typeof widgetId !== 'string' || !Object.hasOwn(WIDGET_REGISTRY, widgetId)) {
    throw new Error(`Unknown widget ID: ${String(widgetId)}`);
  }
  WIDGET_REGISTRY[widgetId].bind(root);
}

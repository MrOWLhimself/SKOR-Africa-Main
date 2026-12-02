import React from 'react';
export default class OptionalIntegrationBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.warn('Optional tracking integration failed', error); }
  render() { return this.state.failed ? null : this.props.children; }
}

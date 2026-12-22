import { Component } from 'react';

export class ClassCounter extends Component<{ step: number }, { total: number }> {
  override state = { total: 0 };
  private readonly add = () => this.setState(({ total }, { step }) => ({ total: total + step }));

  override render() {
    return (
      <button type="button" className="small" data-sample="class" onClick={this.add}>
        合計: {this.state.total}
      </button>
    );
  }
}

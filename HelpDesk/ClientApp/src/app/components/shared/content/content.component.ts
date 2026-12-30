import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { ApiService } from '../../../services/api.service';
import { RouterOutlet } from '@angular/router';
import { hideOpenModals } from '../../../ui/page-behaviors';

@Component({
    selector: 'app-content',
    changeDetection: ChangeDetectionStrategy.Eager,
    templateUrl: './content.component.html',
    imports: [RouterOutlet]
})
export class ContentComponent implements OnInit {

  constructor(public service: ApiService) { }

  ngOnInit() {
  }

  // A window left open would leave its dimmed background over the next screen.
  closeWindows() { hideOpenModals(); }



}

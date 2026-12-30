import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { HdButtonDirective } from '../../../ui/hd-button.directive';
import { ApiService } from '../../../services/api.service';
import { FormBuilder, FormGroup, Validators, FormsModule, ReactiveFormsModule } from '@angular/forms';

@Component({
    selector: 'app-login',
    templateUrl: './login.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ['./login.component.css'],
    imports: [FormsModule, ReactiveFormsModule, HdButtonDirective]
})
export class LoginComponent implements OnInit {

  constructor(public service: ApiService, private formBuilder: FormBuilder) { }

  title = this.service.aplicationName;
  isLoading = false;
  form: FormGroup;

  ngOnInit() {
    this.initializeLoginForm();
  }

  initializeLoginForm = (): void => {
    this.form = this.formBuilder.group({
      user: ['', Validators.required],
      pwd: ['', Validators.required]
    });
  }

  singIn(){
    const values = this.form.value;
    this.isLoading =true;
    const obj = {
      CuentaUsuario: values.user,
      Contrasena: values.pwd
    }

    this.service.post('Login', obj)
    .subscribe(res=>{
      if(res===null){
        this.service.notify('Acceso Denegado','Verifique el usuario o la contraseña, o sino comuníquese con soporte.','error');
      }else{
        this.service.setUser(res);
      }
      this.isLoading =false;
    },error => {
      // Shows the message from the server (for example a locked account), or a generic one when there is none.
      this.service.handleHttpError(error);
      this.isLoading = false;
    });
  }
}
